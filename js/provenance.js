/* Provenance contract: every displayed input carries a status, a source and,
   when it came from a public API, the timestamp of the fetch.

   Statuses
     live   - fetched from a public API and inside its freshness budget
     stale  - fetched from a public API but older than its budget
     input  - hand-entered strategy parameter or stated assumption
     mock   - synthetic placeholder, not sourced and not a strategy input
     mixed  - derived from more than one of the statuses above

   Browser: window.YDProvenance. Node: module.exports. No DOM, no fetch. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.YDProvenance = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var STATUS = { LIVE: "live", STALE: "stale", INPUT: "input", MOCK: "mock", MIXED: "mixed" };
  var LABELS = { live: "LIVE", stale: "STALE", input: "INPUT", mock: "MOCK", mixed: "MIXED" };

  function isStatus(s) { return Object.prototype.hasOwnProperty.call(LABELS, s); }

  function esc(s) {
    return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function pad(n) { return n < 10 ? "0" + n : String(n); }

  function formatUtc(iso) {
    if (!iso) return null;
    var d = new Date(iso);
    if (isNaN(d.getTime())) return null;
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()) +
      " " + pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()) + " UTC";
  }

  function formatAge(ms) {
    if (ms === null || ms === undefined || !isFinite(ms)) return null;
    var s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return s + "s";
    var m = Math.round(s / 60);
    if (m < 60) return m + "m";
    var h = Math.round(m / 60);
    if (h < 48) return h + "h";
    return Math.round(h / 24) + "d";
  }

  function ageMs(field, now) {
    if (!field || !field.fetchedAt) return null;
    var t = Date.parse(field.fetchedAt);
    if (!isFinite(t)) return null;
    var at = now === null || now === undefined ? Date.now() : now;
    return Math.max(0, at - t);
  }

  function field(path, value, opts) {
    opts = opts || {};
    var status = isStatus(opts.status) ? opts.status : STATUS.MOCK;
    return {
      path: path,
      value: value,
      status: status,
      source: opts.source || null,
      sourceUrl: opts.sourceUrl || null,
      fetchedAt: opts.fetchedAt || null,
      maxAgeMs: opts.maxAgeMs === null || opts.maxAgeMs === undefined ? null : opts.maxAgeMs,
      note: opts.note || null,
      label: opts.label || null,
      group: opts.group || null,
      kind: opts.kind || null,
      parts: opts.parts || null
    };
  }

  function copy(f, extra) {
    var out = {};
    Object.keys(f).forEach(function (k) { out[k] = f[k]; });
    Object.keys(extra || {}).forEach(function (k) { out[k] = extra[k]; });
    return out;
  }

  /* A live value that outlives its freshness budget becomes stale. It never
     quietly stays live, and it never quietly turns into mock. */
  function withFreshness(f, now) {
    if (!f) return null;
    if (f.status === STATUS.LIVE && f.fetchedAt && f.maxAgeMs !== null) {
      var age = ageMs(f, now);
      if (age !== null && age > f.maxAgeMs) {
        return copy(f, {
          status: STATUS.STALE,
          ageMs: age,
          note: (f.note ? f.note + " " : "") + "Over its " + formatAge(f.maxAgeMs) +
            " freshness budget (age " + formatAge(age) + ")."
        });
      }
    }
    return f;
  }

  function laterFetch(parts) {
    var latest = null;
    (parts || []).forEach(function (p) {
      if (!p || !p.fetchedAt) return;
      var t = Date.parse(p.fetchedAt);
      if (isFinite(t) && (latest === null || t > latest)) latest = t;
    });
    return latest === null ? null : new Date(latest).toISOString();
  }

  /* Derived values carry the weakest combination of their inputs. If the
     inputs are all one status, the derived value has that status. If they
     differ, the value is mixed and the parts list says exactly why. */
  function derive(path, value, parts, opts) {
    opts = opts || {};
    parts = (parts || []).filter(Boolean);
    var seen = {};
    parts.forEach(function (p) { if (isStatus(p.status)) seen[p.status] = true; });
    var keys = Object.keys(seen);
    var status = keys.length === 1 ? keys[0] : STATUS.MIXED;
    return field(path, value, {
      status: status,
      source: opts.source || "Derived",
      sourceUrl: opts.sourceUrl || null,
      fetchedAt: opts.fetchedAt || laterFetch(parts),
      maxAgeMs: opts.maxAgeMs === undefined ? null : opts.maxAgeMs,
      note: opts.note || null,
      label: opts.label || null,
      group: opts.group || null,
      kind: opts.kind || null,
      parts: parts.map(function (p) {
        return { path: p.path, status: p.status, source: p.source, fetchedAt: p.fetchedAt };
      })
    });
  }

  function counts(parts) {
    var out = {};
    (parts || []).forEach(function (p) {
      if (p && isStatus(p.status)) out[p.status] = (out[p.status] || 0) + 1;
    });
    return out;
  }

  function describe(f) {
    if (!f) return "No provenance";
    var bits = [LABELS[f.status] || "UNKNOWN"];
    if (f.status === STATUS.MIXED && f.parts && f.parts.length) {
      var c = counts(f.parts);
      var detail = Object.keys(c).map(function (k) { return c[k] + " " + (LABELS[k] || k).toLowerCase(); }).join(", ");
      bits.push("from " + detail);
    } else if (f.source) {
      bits.push(f.source);
    }
    if (f.fetchedAt) {
      bits.push("fetched " + formatUtc(f.fetchedAt));
      var age = ageMs(f);
      if (age !== null) bits.push(formatAge(age) + " old");
    }
    if (f.status === STATUS.INPUT && !f.source) bits.push("hand-entered");
    if (f.status === STATUS.MOCK && !f.note) bits.push("synthetic placeholder");
    if (f.note) bits.push(f.note);
    return bits.join(" / ");
  }

  function shortSource(s) {
    if (!s) return "";
    var t = String(s);
    return t.length > 30 ? t.slice(0, 27) + "..." : t;
  }

  function badge(f, opts) {
    if (!f) return "";
    opts = opts || {};
    var title = describe(f);
    var text = opts.text || LABELS[f.status] || "UNKNOWN";
    var html = '<span class="prov prov-' + esc(f.status) + '" title="' + esc(title) + '"' +
      ' data-status="' + esc(f.status) + '"';
    if (f.path) html += ' data-path="' + esc(f.path) + '"';
    html += ">" + esc(text);
    if (opts.source && (f.status === STATUS.LIVE || f.status === STATUS.STALE) && f.source) {
      html += '<span class="prov-src">' + esc(shortSource(f.source)) + "</span>";
    }
    if (opts.time && f.fetchedAt) {
      var t = formatUtc(f.fetchedAt);
      if (t) html += '<span class="prov-time">' + esc(t.replace(" UTC", "")) + "</span>";
    }
    html += "</span>";
    return html;
  }

  function summary(fields) {
    var out = { live: 0, stale: 0, input: 0, mock: 0, mixed: 0, total: 0 };
    Object.keys(fields || {}).forEach(function (k) {
      var s = fields[k] && fields[k].status;
      if (isStatus(s)) { out[s] += 1; out.total += 1; }
    });
    return out;
  }

  function sources(fields) {
    var seen = {};
    Object.keys(fields || {}).forEach(function (k) {
      var f = fields[k];
      if (!f || (f.status !== STATUS.LIVE && f.status !== STATUS.STALE) || !f.source) return;
      var key = f.source + "|" + (f.sourceUrl || "");
      if (!seen[key]) {
        seen[key] = {
          source: f.source,
          sourceUrl: f.sourceUrl || null,
          fetchedAt: f.fetchedAt || null,
          fields: 0
        };
      }
      seen[key].fields += 1;
      if (f.fetchedAt && (!seen[key].fetchedAt || Date.parse(f.fetchedAt) > Date.parse(seen[key].fetchedAt))) {
        seen[key].fetchedAt = f.fetchedAt;
      }
    });
    return Object.keys(seen).map(function (k) { return seen[k]; }).sort(function (a, b) {
      return a.source.localeCompare(b.source);
    });
  }

  function badgeFor(path, fields, opts) {
    return badge(fields && fields[path], opts);
  }

  return {
    STATUS: STATUS,
    LABELS: LABELS,
    field: field,
    derive: derive,
    withFreshness: withFreshness,
    ageMs: ageMs,
    formatUtc: formatUtc,
    formatAge: formatAge,
    describe: describe,
    badge: badge,
    badgeFor: badgeFor,
    summary: summary,
    sources: sources,
    esc: esc
  };
});
