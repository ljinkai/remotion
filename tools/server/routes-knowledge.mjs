import { renderKnowledgeHtml } from "../knowledge-page.mjs";
import { organizeKnowledge } from "../knowledge-script.mjs";
import {
  buildKnowledgeProps,
  retimeKnowledgeProps,
} from "../knowledge-content.mjs";
import { withVerifiedHostEvidence } from "../host-evidence.mjs";
import { getKnowledgeBundle } from "./bundles.mjs";
import { readJson, send, sendJson } from "./http-utils.mjs";

export const handleKnowledgeRoutes = async (req, res, pathname, { root }) => {
  if (req.method === "GET" && pathname === "/knowledge") {
    send(res, 200, renderKnowledgeHtml(), {
      "content-type": "text/html; charset=utf-8",
    });
    return true;
  }

  if (req.method === "GET" && pathname === "/knowledge-bundle.js") {
    send(res, 200, await getKnowledgeBundle(root), {
      "content-type": "text/javascript; charset=utf-8",
    });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/knowledge/outline") {
    const body = await readJson(req);
    sendJson(res, 200, await organizeKnowledge(body));
    return true;
  }

  if (req.method === "POST" && pathname === "/api/knowledge/plan") {
    const body = await readJson(req);
    const props = retimeKnowledgeProps(
      await withVerifiedHostEvidence(buildKnowledgeProps(body.document), root),
    );
    sendJson(res, 200, { props });
    return true;
  }

  return false;
};
