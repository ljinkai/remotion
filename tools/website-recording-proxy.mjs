import http from "node:http";
import net from "node:net";
import dns from "node:dns/promises";
import { fileURLToPath } from "node:url";

const denied = new net.BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
])
  denied.addSubnet(address, prefix, "ipv4");
const globalV6 = new net.BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
for (const [address, prefix] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
])
  denied.addSubnet(address, prefix, "ipv6");

export const isPublicRecordingAddress = (address) => {
  const version = net.isIP(address);
  if (version === 4) return !denied.check(address, "ipv4");
  return (
    version === 6 &&
    globalV6.check(address, "ipv6") &&
    !denied.check(address, "ipv6")
  );
};

export const resolveRecordingTarget = async (hostname, lookup = dns.lookup) => {
  const name = hostname.replace(/^\[|\]$/g, "");
  const addresses = net.isIP(name)
    ? [{ address: name, family: net.isIP(name) }]
    : await Promise.race([
        lookup(name, { all: true, verbatim: true }),
        new Promise((_, reject) => {
          const timer = setTimeout(
            () => reject(new Error("DNS timeout")),
            5000,
          );
          timer.unref();
        }),
      ]);
  if (
    !addresses.length ||
    addresses.some(({ address }) => !isPublicRecordingAddress(address))
  )
    throw new Error("Target is not public");
  return addresses[0]; // Connect to this checked IP, never resolve again in the socket.
};

// This process is the only egress permitted by the recorder container firewall.
// It sees every new HTTP request / TLS CONNECT, including redirects and subresources.
export const createRecordingProxy = ({
  lookup = dns.lookup,
  connect = net.connect,
  maxConnections = 128,
} = {}) => {
  let connections = 0;
  const sockets = new Set();
  const open = async (hostname, port) => {
    if (![80, 443].includes(port)) throw new Error("Port denied");
    const target = await resolveRecordingTarget(hostname, lookup);
    return connect({ host: target.address, port, family: target.family });
  };
  const server = http.createServer(async (req, res) => {
    let upstream;
    try {
      const url = new URL(req.url);
      if (
        url.protocol !== "http:" ||
        url.username ||
        url.password ||
        req.headers.upgrade
      )
        throw new Error("Protocol denied");
      const port = Number(url.port || 80);
      upstream = await open(url.hostname, port);
      upstream.setTimeout(30000, () => upstream.destroy());
      const agent = new http.Agent({ keepAlive: false });
      agent.createConnection = () => upstream;
      const headers = { ...req.headers, host: url.host, connection: "close" };
      for (const key of ["proxy-authorization", "proxy-connection", "upgrade"])
        delete headers[key];
      const proxy = http.request(
        {
          hostname: url.hostname,
          port,
          path: url.pathname + url.search,
          method: req.method,
          headers,
          agent,
        },
        (response) => {
          res.writeHead(response.statusCode || 502, response.headers);
          let bytes = 0;
          response.on("data", (chunk) => {
            bytes += chunk.length;
            if (bytes > 32 * 1024 * 1024)
              response.destroy(new Error("Resource too large"));
          });
          response.on("error", () => res.destroy());
          response.pipe(res);
        },
      );
      proxy.on("error", () => {
        if (!res.headersSent) res.writeHead(502);
        res.end();
      });
      req.on("aborted", () => proxy.destroy());
      res.on("close", () => {
        proxy.destroy();
        agent.destroy();
      });
      req.pipe(proxy);
    } catch {
      upstream?.destroy();
      res.writeHead(403);
      res.end("Recording network policy denied target");
    }
  });
  server.on("connect", async (req, client, head) => {
    let upstream;
    try {
      const target = new URL(`https://${req.url}`);
      if (
        target.username ||
        target.password ||
        target.pathname !== "/" ||
        target.search ||
        target.hash
      )
        throw new Error("Invalid CONNECT");
      // Only TLS destinations; arbitrary protocols cannot tunnel to other ports.
      if (Number(target.port || 443) !== 443) throw new Error("Port denied");
      upstream = await open(target.hostname, 443);
      if (client.destroyed) {
        upstream.destroy();
        return;
      }
      const fail = () => {
        client.destroy();
        upstream.destroy();
      };
      upstream.on("error", fail);
      client.on("error", fail);
      upstream.setTimeout(30000, fail);
      client.setTimeout(30000, fail);
      upstream.once("connect", () => {
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head.length) upstream.write(head);
        let bytes = 0;
        const count = (chunk) => {
          bytes += chunk.length;
          if (bytes > 64 * 1024 * 1024) fail();
        };
        upstream.on("data", count);
        client.on("data", count);
        upstream.pipe(client);
        client.pipe(upstream);
      });
      client.once("close", () => upstream.destroy());
      upstream.once("close", () => client.destroy());
    } catch {
      upstream?.destroy();
      if (!client.destroyed)
        client.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    }
  });
  server.on("upgrade", (_req, socket) => socket.destroy());
  server.on("connection", (socket) => {
    if (connections >= maxConnections) {
      socket.destroy();
      return;
    }
    connections++;
    sockets.add(socket);
    socket.on("error", () => {});
    socket.once("close", () => {
      connections--;
      sockets.delete(socket);
    });
  });
  server.headersTimeout = 10000;
  server.requestTimeout = 30000;
  server.on("close", () => {
    for (const socket of sockets) socket.destroy();
  });
  server.closeAllRecordingConnections = () => {
    for (const socket of sockets) socket.destroy();
  };
  return server;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const proxy = createRecordingProxy();
  proxy.listen(Number(process.env.RECORDING_PROXY_PORT || 3128), "0.0.0.0");
}
