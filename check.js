// Access test: reads row 1 of public.access_test.
// The publishable key is meant to be public; Row Level Security on the table only allows reading.
// Never put a service_role / secret key in this repository.
const SUPABASE_URL = "https://dmqiripxugieefpuaixx.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_uwdpPRkD-QdzO-EcbjOGHQ_a5xidTOr";

const statusEl = document.getElementById("status");
const detailsEl = document.getElementById("details");

function show(cls, statusText, lines) {
  statusEl.className = cls;
  statusEl.textContent = statusText;
  detailsEl.replaceChildren(...lines.map((l) => {
    const div = document.createElement("div");
    div.textContent = l;
    return div;
  }));
}

async function check() {
  show("wait", "عم يتصل...", []);
  const started = performance.now();
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 15000);
  try {
    const res = await fetch(
      SUPABASE_URL + "/rest/v1/access_test?select=message&id=eq.1",
      { headers: { apikey: SUPABASE_PUBLISHABLE_KEY }, signal: timeout.signal }
    );
    const ms = Math.round(performance.now() - started);
    if (!res.ok) {
      show("err", "ما في اتصال", ["رد السيرفر برمز " + res.status, "المدة: " + ms + " ملي ثانية"]);
      return;
    }
    const rows = await res.json();
    const msg = rows.length ? String(rows[0].message) : "(ما في بيانات)";
    show("ok", msg, [
      "الوقت: " + new Date().toLocaleString("ar-SY"),
      "سرعة الرد: " + ms + " ملي ثانية",
    ]);
  } catch (e) {
    const ms = Math.round(performance.now() - started);
    const why = e.name === "AbortError" ? "ما رد خلال 15 ثانية" : "الموقع ما قدر يوصل لقاعدة البيانات";
    show("err", "ما في اتصال", [why, "المدة: " + ms + " ملي ثانية"]);
  } finally {
    clearTimeout(timer);
  }
}

document.getElementById("retry").addEventListener("click", check);
check();
