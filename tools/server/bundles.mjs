import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import esbuild from "esbuild";
import { compositionIdForProps } from "../beat-spec.mjs";
import { embedLocalAudioAsDataUrls } from "../embed-audio-data-urls.mjs";

let clientBundle = null;
let knowledgeBundle = null;

export const getClientBundle = async (root) => {
  if (clientBundle && process.env.NODE_ENV === "production") {
    return clientBundle;
  }

  const result = await esbuild.build({
    entryPoints: [path.join(root, "tools", "workbench-client.jsx")],
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    jsx: "automatic",
    define: {
      "process.env.NODE_ENV": JSON.stringify("development"),
    },
    loader: {
      ".ts": "ts",
      ".tsx": "tsx",
    },
  });

  clientBundle = result.outputFiles[0].text;
  return clientBundle;
};

export const getKnowledgeBundle = async (root) => {
  if (knowledgeBundle && process.env.NODE_ENV === "production") {
    return knowledgeBundle;
  }
  const result = await esbuild.build({
    entryPoints: [path.join(root, "tools/knowledge-client.jsx")],
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": JSON.stringify("development") },
    loader: { ".ts": "ts", ".tsx": "tsx" },
  });
  knowledgeBundle = result.outputFiles[0].text;
  return knowledgeBundle;
};

const localRemotionCommand = (root) => {
  const binary = path.join(root, "node_modules", ".bin", "remotion");
  return { command: binary, prefix: [] };
};

export const renderVideo = async (props, { root, outDir, tmpDir }) => {
  await mkdir(outDir, { recursive: true });
  await mkdir(tmpDir, { recursive: true });

  const id = new Date()
    .toISOString()
    .replace(/[-:.TZ]/g, "")
    .slice(0, 14);
  const propsPath = path.join(tmpDir, `props-${id}.json`);
  const aspect =
    props?.templateId === "knowledge" || props?.contentMode === "knowledge"
      ? "landscape"
      : props?.templateId === "host"
        ? "portrait"
        : props?.aspect === "portrait"
          ? "portrait"
          : "landscape";
  const compositionId = compositionIdForProps({ ...props, aspect });
  if (
    ["HostExplainer", "KnowledgeExplainer"].includes(compositionId) &&
    (!Array.isArray(props?.beats) || props.beats.length === 0)
  ) {
    throw new Error("主持人模板需要先生成分镜");
  }
  const outputName = `markdown-video-${aspect}-${id}.mp4`;
  const outputPath = path.join(outDir, outputName);
  const renderProps = await embedLocalAudioAsDataUrls(
    { ...props, aspect },
    root,
  );
  await writeFile(propsPath, JSON.stringify(renderProps, null, 2), "utf8");

  const { command, prefix } = localRemotionCommand(root);
  const args = [
    ...prefix,
    "render",
    compositionId,
    outputPath,
    `--props=${propsPath}`,
    "--public-dir=public",
  ];

  await new Promise((resolve, reject) => {
    const proc = spawn(command, args, {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";

    proc.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    proc.stdout.on("data", (chunk) => {
      process.stdout.write(chunk);
    });
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(
        new Error(
          stderr.slice(-2400) || `Remotion render failed with code ${code}`,
        ),
      );
    });
  });

  return { file: outputName, url: `/renders/${outputName}` };
};
