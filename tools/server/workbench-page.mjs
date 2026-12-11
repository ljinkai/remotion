export const renderWorkbenchHtml = () => `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Remotion Markdown Workbench</title>
    <link rel="stylesheet" href="/video.css" />
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        background: #f4f6f8;
        color: #17202a;
        font-family: Inter, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
      }
      button, textarea, input { font: inherit; }
      button {
        border: 0;
        border-radius: 8px;
        padding: 10px 14px;
        background: #17202a;
        color: white;
        font-weight: 700;
        cursor: pointer;
      }
      button.secondary { background: #e7ebef; color: #17202a; }
      button:disabled { cursor: not-allowed; opacity: .55; }
      a { color: #0f766e; font-weight: 700; text-decoration: none; }
      .shell {
        display: grid;
        grid-template-columns: minmax(300px, 360px) minmax(0, 1fr);
        height: 100vh;
        overflow: hidden;
      }
      .panel {
        min-width: 0;
        overflow-y: auto;
        overflow-x: hidden;
        scrollbar-gutter: stable;
        display: flex;
        flex-direction: column;
        min-height: 0;
        padding: 16px 16px 12px;
        background: white;
        border-right: 1px solid #dde3ea;
      }
      .recordingPanel {
        flex: 0 0 auto;
        min-width: 0;
        margin: 12px 0 16px;
        padding: 14px;
        border: 1px solid #dde3ea;
        border-radius: 12px;
        background: #f8fafc;
        font-size: 13px;
        line-height: 1.5;
      }
      .recordingPanel h3 { margin: 0 0 8px; font-size: 16px; }
      .recordingNotice { padding: 10px; border-radius: 8px; background: #fff8e6; color: #806020; font-size: 12px; overflow-wrap: anywhere; }
      .recordingControls { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
      .recordingPanel select, .recordingUrl { min-width: 0; max-width: 100%; border: 1px solid #cdd5df; border-radius: 7px; padding: 8px; background: white; color: #17202a; font: inherit; }
      .recordingControls > button { width: 100%; }
      .recordingPanel button { font-size: 12px; padding: 8px 10px; }
      .recordingList { max-height: min(50vh, 480px); overflow-y: auto; overflow-x: hidden; overscroll-behavior-y: auto; scrollbar-gutter: stable; }
      .recordingCard { min-width: 0; border: 1px solid #e1e7ed; border-radius: 9px; background: white; padding: 12px; margin: 0 0 10px; overflow-wrap: anywhere; }
      .recordingCard:last-child { margin-bottom: 0; }
      .recordingTitle { display: block; font-size: 13px; line-height: 1.6; }
      .recordingUrl { width: 100%; margin: 10px 0; }
      .recordingCandidates { display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; color: #687586; font-size: 12px; }
      .recordingPanel .recordingCandidate { display: block; width: 100%; min-width: 0; text-align: left; white-space: normal; overflow-wrap: anywhere; word-break: break-word; color: #0f766e; background: #edf7f5; font-weight: 500; }
      .recordingPanel .recordingCandidate:hover { background: #dcefeb; }
      .recordingPanel :is(button, input, select, .recordingList):focus-visible { outline: 2px solid #0f766e; outline-offset: 2px; }
      .recordingDialog { width: min(1040px, 94vw); height: min(740px, 90dvh); max-height: 90dvh; padding: 0; border: 1px solid #dde3ea; border-radius: 16px; color: #17202a; box-shadow: 0 24px 80px #17202a40; }
      .recordingDialog::backdrop { background: #17202a80; backdrop-filter: blur(3px); }
      .recordingDialog .recordingPanel { height: 100%; display: flex; flex-direction: column; margin: 0; padding: 20px; border: 0; border-radius: 0; }
      .recordingHeader { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-shrink: 0; }
      .recordingHeader p { margin: 0 0 12px; color: #687586; }
      .recordingBatchBar { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 12px; flex-shrink: 0; }
      .recordingSettings summary { padding: 8px 0; cursor: pointer; color: #536170; }
      .recordingDialog .recordingControls { margin: 4px 0; }
      .recordingWorkspace { display: grid; grid-template-columns: 270px minmax(0, 1fr); gap: 16px; min-height: 0; flex: 1; }
      .recordingDialog .recordingList { max-height: none; border-right: 1px solid #dde3ea; padding-right: 10px; }
      .recordingPanel .recordingCaseButton { width: 100%; text-align: left; background: transparent; color: #536170; padding: 12px; margin-bottom: 6px; border: 1px solid transparent; }
      .recordingCaseButton strong { display: block; line-height: 1.5; overflow-wrap: anywhere; font-weight: 600; }
      .recordingCaseButton small { display: block; font-weight: 400; margin-top: 6px; color: #687586; }
      .recordingPanel .recordingCaseButton:hover { background: #eef2f6; }
      .recordingPanel .recordingCaseButton.active { background: #edf7f5; color: #0f766e; border-color: #b5dbd5; }
      .recordingDetail { min-width: 0; overflow: auto; padding: 2px; }
      .recordingDialog .recordingCard { padding: 16px; }
      .recordingDialog .recordingTitle { font-size: 16px; margin-bottom: 20px; }
      .recordingFieldLabel { display: block; font-size: 12px; color: #687586; }
      .recordingDialog .recordingCandidates { flex-direction: row; flex-wrap: wrap; }
      .recordingCandidates > span { width: 100%; }
      .recordingDialog .recordingCandidate { width: auto; }
      .recordingUse { margin-top: 12px; }
      .recordingScreenshot { margin: 16px 0 0; text-align: center; }
      .recordingScreenshot img { display: block; width: 100%; max-height: 260px; object-fit: contain; background: #eef2f6; border-radius: 8px; }
      .recordingScreenshot figcaption { margin-top: 8px; color: #687586; font-size: 12px; }
      .recordingNotice { flex-shrink: 0; margin: 0 0 12px; }
      .recordingNotice summary { cursor: pointer; margin-top: 4px; }
      @media (max-width: 640px) {
        .recordingDialog .recordingPanel { padding: 12px; }
        .recordingWorkspace { grid-template-columns: 1fr; grid-template-rows: 120px minmax(0, 1fr); gap: 10px; }
        .recordingDialog .recordingList { border-right: 0; border-bottom: 1px solid #dde3ea; padding: 0 0 8px; }
        .recordingBatchBar { flex-wrap: wrap; }
      }
      .workspace {
        display: flex;
        flex-direction: column;
        min-width: 0;
        min-height: 0;
        padding: 12px 12px 12px;
        overflow: hidden;
      }
      .workspaceMain {
        flex: 1;
        min-height: 0;
        display: grid;
        grid-template-columns: minmax(0, 1.35fr) minmax(260px, 0.9fr);
        gap: 12px;
      }
      .previewCol {
        display: flex;
        flex-direction: column;
        min-width: 0;
        min-height: 0;
      }
      .cueCol {
        min-width: 0;
        min-height: 0;
        display: flex;
        flex-direction: column;
      }
      .brand {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        align-items: center;
        margin-bottom: 12px;
        flex: 0 0 auto;
      }
      h1 { margin: 0; font-size: 18px; line-height: 1.2; }
      .meta { margin-top: 4px; color: #687586; font-size: 12px; }
      .editorTabs {
        display: flex;
        gap: 4px;
        margin-bottom: 10px;
        padding: 3px;
        border-radius: 8px;
        background: #eef2f6;
        flex: 0 0 auto;
      }
      .editorTab {
        flex: 1;
        padding: 7px 10px;
        border-radius: 6px;
        background: transparent;
        color: #536170;
        font-size: 13px;
        font-weight: 700;
      }
      .editorTab.active {
        background: white;
        color: #17202a;
        box-shadow: 0 1px 2px rgba(15, 23, 42, .08);
      }
      .editorBody {
        flex: 1;
        min-height: 240px;
        display: flex;
        flex-direction: column;
      }
      textarea.mdEditor {
        width: 100%;
        flex: 1;
        min-height: 0;
        height: auto;
        resize: none;
        border: 1px solid #cdd5df;
        border-radius: 8px;
        padding: 12px;
        color: #17202a;
        background: #fbfcfd;
        line-height: 1.55;
      }
      .panelActions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 10px;
        flex: 0 0 auto;
      }
      .panelActions button { padding: 8px 12px; font-size: 13px; }
      .toolbar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px 14px;
        margin-bottom: 10px;
        padding: 8px 10px;
        border: 1px solid #dde3ea;
        border-radius: 8px;
        background: white;
        flex: 0 0 auto;
      }
      .toolbarGroup {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      .toolbarGroup > span {
        color: #687586;
        font-size: 12px;
        font-weight: 700;
        white-space: nowrap;
      }
      .toolbarGrow { flex: 1; min-width: 8px; }
      .seg {
        display: inline-flex;
        padding: 2px;
        border-radius: 7px;
        background: #eef2f6;
      }
      .seg button {
        padding: 6px 10px;
        border-radius: 5px;
        background: transparent;
        color: #536170;
        font-size: 12px;
        font-weight: 700;
      }
      .seg button.active {
        background: white;
        color: #17202a;
        box-shadow: 0 1px 2px rgba(15, 23, 42, .08);
      }
      .swatchRow { display: inline-flex; gap: 6px; align-items: center; }
      .swatchBtn {
        width: 22px;
        height: 22px;
        padding: 0;
        border-radius: 999px;
        border: 2px solid transparent;
        background: #111;
      }
      .swatchBtn.active {
        border-color: #0f766e;
        box-shadow: 0 0 0 2px rgba(15, 118, 110, .2);
      }
      .swatchBtn[data-template="midnight"] {
        background: linear-gradient(135deg, #07090d, #38d6c6 55%, #ff7b68);
      }
      .swatchBtn[data-template="noir"] {
        background: linear-gradient(135deg, #050505, #e8c547 60%, #f5f5f5);
      }
      .swatchBtn[data-template="ocean"] {
        background: linear-gradient(135deg, #061018, #5ec8ff 55%, #7ad7c5);
      }
      .swatchBtn[data-template="ember"] {
        background: linear-gradient(135deg, #120a08, #ff8a5b 55%, #ffc857);
      }
      .swatchBtn[data-template="studio"] {
        background: linear-gradient(135deg, #0e1116, #64d2ff 50%, #a78bfa);
      }
      .swatchBtn[data-template="host"] {
        background: linear-gradient(135deg, #f4f1ea, #ff4d1c 55%, #161616);
      }
      .toolbarActions { display: flex; flex-wrap: wrap; gap: 8px; }
      .toolbarActions button { padding: 7px 12px; font-size: 13px; }
      .voiceSelect {
        max-width: min(320px, 42vw);
        padding: 6px 8px;
        border: 1px solid #cfd8e3;
        border-radius: 7px;
        background: #fff;
        color: #17202a;
        font-size: 12px;
        font-weight: 600;
      }
      .voicePreviewBtn { padding: 6px 10px; font-size: 12px; }
      .stage {
        border-radius: 8px;
        overflow: hidden;
        background: #07090d;
        box-shadow: 0 10px 28px rgba(20, 29, 39, .14);
        max-height: min(52vh, 520px);
        display: flex;
        justify-content: center;
        align-items: center;
        flex: 0 0 auto;
      }
      .stage--portrait {
        background: #0b0e14;
        padding: 8px 0;
        max-height: min(56vh, 560px);
      }
      .previewMeta {
        margin: 8px 0 0;
        color: #536170;
        font-size: 12px;
        line-height: 1.5;
        flex: 0 0 auto;
      }
      .previewMeta code {
        font-size: 11px;
        background: #eef2f6;
        padding: 1px 5px;
        border-radius: 4px;
      }
      .status { min-height: 20px; margin-top: 8px; color: #536170; font-size: 12px; flex: 0 0 auto; }
      .status.error { color: #b42318; }
      .weeklyPicker {
        flex: 0 0 auto;
        margin-bottom: 10px;
        padding: 8px 10px;
        border: 1px solid #dde3ea;
        border-radius: 8px;
        background: #f8fafc;
      }
      .weeklyPickerHead {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 8px;
      }
      .weeklyPickerHead strong {
        font-size: 12px;
        color: #17202a;
      }
      .weeklyList {
        display: flex;
        flex-direction: column;
        gap: 6px;
        max-height: 168px;
        overflow: auto;
      }
      .weeklyRow {
        display: grid;
        grid-template-columns: 44px minmax(0, 1fr) auto;
        gap: 8px;
        align-items: center;
        padding: 6px 8px;
        border-radius: 6px;
        background: #fff;
        border: 1px solid #e6ebf0;
      }
      .weeklyRow .issueNo {
        font-size: 12px;
        font-weight: 800;
        color: #0f766e;
      }
      .weeklyRow .issueTitle {
        min-width: 0;
        font-size: 12px;
        line-height: 1.35;
        color: #17202a;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .weeklyRow button {
        padding: 5px 10px;
        font-size: 12px;
      }
      .weeklyEmpty {
        margin: 0;
        font-size: 12px;
        color: #687586;
      }
      .scriptPanel {
        flex: 1;
        min-height: 0;
        overflow: auto;
        border: 1px solid #dde3ea;
        border-radius: 8px;
        background: #fbfcfd;
        padding: 10px 12px;
      }
      .scriptPanel h3 {
        margin: 0 0 8px;
        font-size: 13px;
      }
      .scriptField {
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin-bottom: 10px;
      }
      .scriptField label {
        font-size: 12px;
        font-weight: 700;
        color: #536170;
      }
      .scriptField textarea {
        width: 100%;
        min-height: 72px;
        height: auto;
        resize: vertical;
        border: 1px solid #cdd5df;
        border-radius: 8px;
        padding: 10px;
        background: white;
        line-height: 1.45;
      }
      .copyRow {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 6px;
      }
      .copyRow button { padding: 7px 12px; font-size: 12px; }
      .scriptEmpty {
        margin: 0;
        padding: 18px 8px;
        color: #687586;
        font-size: 13px;
        line-height: 1.5;
      }
      .cueTimeline {
        margin-top: 0;
        height: 100%;
        border: 1px solid #dde3ea;
        border-radius: 8px;
        background: white;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        min-height: 0;
      }
      .cueTimeline.cueTimeline--empty {
        justify-content: flex-start;
      }
      .cueTimelineHeader {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
        padding: 10px 12px;
        border-bottom: 1px solid #eef2f6;
        background: #fbfcfd;
        flex: 0 0 auto;
      }
      .cueTimeline h3 {
        margin: 0;
        font-size: 13px;
      }
      .cueTimelineNow {
        color: #0f766e;
        font-size: 11px;
        font-weight: 700;
        line-height: 1.35;
      }
      .cueTimelineBody {
        flex: 1;
        min-height: 0;
        overflow: auto;
        padding: 8px 10px 12px;
      }
      .cueTimelineEmpty {
        margin: 0;
        padding: 12px;
        color: #687586;
        font-size: 12px;
        line-height: 1.5;
      }
      .cueSceneGroup + .cueSceneGroup {
        margin-top: 10px;
        padding-top: 10px;
        border-top: 1px solid #eef2f6;
      }
      .cueSceneGroup h4 {
        margin: 0 0 6px;
        color: #536170;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: .02em;
        text-transform: uppercase;
      }
      .cueSceneGroup ul {
        list-style: none;
        margin: 0;
        padding: 0;
      }
      .cueRow {
        width: 100%;
        display: flex;
        flex-direction: column;
        gap: 4px;
        align-items: stretch;
        margin: 0 0 6px;
        padding: 8px 10px;
        border: 1px solid #e7ebef;
        border-radius: 8px;
        background: #fff;
        color: #17202a;
        text-align: left;
        cursor: pointer;
      }
      .cueRow:hover { background: #f7fafc; }
      .cueRow.active {
        border-color: #0f766e;
        background: #ecfdf8;
        box-shadow: inset 0 0 0 1px rgba(15, 118, 110, .08);
      }
      .cueTime {
        display: flex;
        flex-direction: column;
        gap: 2px;
        font-size: 11px;
        font-weight: 800;
        color: #334155;
        font-variant-numeric: tabular-nums;
      }
      .cueTime small {
        font-size: 10px;
        font-weight: 600;
        color: #687586;
      }
      .cueText {
        font-size: 12px;
        line-height: 1.45;
      }
      @media (max-width: 1100px) {
        .workspaceMain {
          grid-template-columns: 1fr;
          overflow: auto;
        }
        .cueCol { min-height: 240px; }
        .stage:not(.stage--portrait) { max-height: min(40vh, 420px); }
        /* The portrait Player sets its own 9:16 height. Let this padded frame
           grow around it so small windows do not crop the bottom captions. */
        .stage--portrait { max-height: none; }
      }
      @media (max-width: 980px) {
        .shell {
          grid-template-columns: 1fr;
          height: auto;
          overflow: visible;
        }
        .panel {
          border-right: 0;
          border-bottom: 1px solid #dde3ea;
          max-height: 55vh;
        }
        .workspace { overflow: visible; }
        .workspaceMain { overflow: visible; }
      }
    </style>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/bundle.js"></script>
  </body>
</html>`;
