"use strict";

const fs = require("fs");

/* Read a generated js/live-data.js without evaluating arbitrary code.
   The writer emits exactly `window.YD_LIVE = <json>;` under a comment. */
function parseLiveScript(text) {
  const marker = "window.YD_LIVE =";
  const at = text.indexOf(marker);
  if (at < 0) throw new Error("not a Yield Desk live snapshot: marker missing");
  let json = text.slice(at + marker.length).trim();
  if (json.endsWith(";")) json = json.slice(0, -1).trim();
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch (err) {
    throw new Error("live snapshot is not valid JSON: " + err.message);
  }
  if (!parsed || typeof parsed !== "object" || !parsed.fields || typeof parsed.fields !== "object") {
    throw new Error("live snapshot has no fields object");
  }
  return parsed;
}

function readSnapshotFile(file) {
  return parseLiveScript(fs.readFileSync(file, "utf8"));
}

module.exports = { parseLiveScript, readSnapshotFile };
