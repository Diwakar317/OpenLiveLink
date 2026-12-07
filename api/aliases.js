import { authenticateRequest, getAdminSupabase } from '../lib/supabaseServer.js';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const auth = await authenticateRequest(req);
    if (auth.error) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const supabase = getAdminSupabase();

    if (req.method === 'GET') {
      const { data, error } = await supabase
        .from('payments')
        .select('remarks')
        .eq('source_hash', 'SYS_ALIASES_HASH')
        .maybeSingle();

      if (error) return res.status(500).json({ error: error.message });

      let aliases = {};
      if (data && data.remarks) {
        try {
          aliases = JSON.parse(data.remarks);
        } catch {
          /* ignore malformed JSON */
        }
      }
      return res.status(200).json({ aliases });
    }

    const { aliases } = req.body || {};
    if (!aliases || typeof aliases !== 'object' || Array.isArray(aliases)) {
      return res.status(400).json({ error: 'Invalid aliases payload' });
    }

    const payload = {
      source_hash: 'SYS_ALIASES_HASH',
      transaction_id: 'SYS_ALIASES',
      remarks: JSON.stringify(aliases),
      amount: 0,
      profile_id: 'SYS_ALIASES',
    };

    const { error } = await supabase
      .from('payments')
      .upsert(payload, { onConflict: 'source_hash' });
    if (error) return res.status(500).json({ error: error.message });

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('Aliases API Error:', err.message);
    return res.status(500).json({ error: err.message });
  }
}
