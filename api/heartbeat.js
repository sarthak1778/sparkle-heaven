module.exports = async function heartbeat(req, res) {
  const cronSecret = process.env.CRON_SECRET;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.SUPABASE_URL;
  const authorization = req.headers.authorization || "";

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).end();
  }
  if (!cronSecret || authorization !== `Bearer ${cronSecret}` || !serviceRoleKey || !supabaseUrl) {
    return res.status(401).end();
  }

  const endpoint = `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/heartbeat?on_conflict=id`;
  const id = Math.floor(Date.now() / 1000);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal"
      },
      body: JSON.stringify({ id, last_ping: new Date().toISOString() })
    });
    if (!response.ok) return res.status(502).end();
    return res.status(204).end();
  } catch (_) {
    return res.status(502).end();
  }
};
