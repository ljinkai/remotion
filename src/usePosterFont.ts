import { useEffect, useState } from "react";
import {
  cancelRender,
  continueRender,
  delayRender,
  staticFile,
} from "remotion";

let posterFont: Promise<void> | undefined;
const loadPosterFont = () => {
  if (!posterFont) {
    const face = new FontFace(
      "Source Han Sans CN",
      `url("${staticFile("fonts/SourceHanSansCN-Heavy.otf")}") format("opentype")`,
      { weight: "900", style: "normal" },
    );
    posterFont = face.load().then((loaded) => {
      document.fonts.add(loaded);
    });
  }
  return posterFont;
};

// Hold exported frames until the local font is ready, including frame zero.
export const usePosterFont = () => {
  const [handle] = useState(() => delayRender("Loading cover title font"));
  useEffect(() => {
    loadPosterFont().then(() => continueRender(handle), cancelRender);
    return () => continueRender(handle);
  }, [handle]);
};
