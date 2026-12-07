import { authenticateRequest, getAdminSupabase } from '../lib/supabaseServer.js';
import { groupTransactions } from '../src/utils/statementParser.js';

export function sanitizePostgrestSearch(value) {
  return String(value || '')
    .replace(/[(),.]/g, ' ')
    .replace(/%/g, '\\%')
    .replace(/_/g, '\\_')
    .trim();
}

export function getMonthDateRange(monthStr) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthStr || ''));
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const mon = parseInt(match[2], 10);
  if (mon < 1 || mon > 12) return null;
  const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return {
    start: `${match[1]}-${match[2]}-01`,
    end: `${match[1]}-${match[2]}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function deduplicateBySourceHash(transactions) {
  const byHash = new Map();
  for (const txn of transactions) {
    if (txn && txn.source_hash) {
      byHash.set(txn.source_hash, txn);
    }
  }
  return Array.from(byHash.values());
}

export default async function handler(req, res) {
  if (
    req.method !== 'GET' &&
    req.method !== 'PUT' &&
    req.method !== 'POST' &&
    req.method !== 'DELETE'
  ) {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const auth = await authenticateRequest(req);
    if (auth.error) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const supabase = getAdminSupabase();

    if (req.method === 'GET' && req.query?.mode === 'grouped') {
      const {
        search = '',
        filter = 'all',
        sort = 'volume',
        page = 1,
        pageSize = 15,
      } = req.query;

      const { data: allPayments, error } = await supabase.from('payments').select('*').limit(10000);
      if (error) throw error;

      const aliasRow = allPayments.find((p) => p.transaction_id === 'SYS_ALIASES');
      let aliases = {};
      if (aliasRow && aliasRow.remarks) {
        try {
          aliases = JSON.parse(aliasRow.remarks);
        } catch {
          /* ignore malformed JSON */
        }
      }

      let grouped = groupTransactions(allPayments, aliases);

      if (search) {
        const ls = search.toLowerCase();
        grouped = grouped.filter(
          (g) =>
            g.name.toLowerCase().includes(ls) ||
            g.identifiers.some((id) => id.toLowerCase().includes(ls))
        );
      }

      if (filter === 'paid') grouped = grouped.filter((g) => g.totalPaid > 0);
      else if (filter === 'received') grouped = grouped.filter((g) => g.totalReceived > 0);

      grouped.sort((a, b) => {
        if (sort === 'volume') return b.totalPaid + b.totalReceived - (a.totalPaid + a.totalReceived);
        if (sort === 'paid') return b.totalPaid - a.totalPaid;
        if (sort === 'received') return b.totalReceived - a.totalReceived;
        if (sort === 'recent') {
          return new Date(b.lastTransactionDate || 0) - new Date(a.lastTransactionDate || 0);
        }
        if (sort === 'alpha') return a.name.localeCompare(b.name);
        return 0;
      });

      const parsedPageSize = Math.max(1, parseInt(pageSize, 10) || 15);
      const totalItems = grouped.length;
      const totalPages = Math.ceil(totalItems / parsedPageSize) || 1;
      const currentPage = Math.max(1, Math.min(parseInt(page, 10) || 1, totalPages));
      const startIndex = (currentPage - 1) * parsedPageSize;
      const paginatedData = grouped.slice(startIndex, startIndex + parsedPageSize);

      const summary = {
        totalPaid: grouped.reduce((sum, g) => sum + g.totalPaid, 0),
        totalReceived: grouped.reduce((sum, g) => sum + g.totalReceived, 0),
      };

      return res.status(200).json({
        data: paginatedData,
        pagination: { currentPage, totalPages, totalItems, pageSize: parsedPageSize },
        summary,
      });
    }

    if (req.method === 'PUT') {
      return handlePut(req, res, supabase);
    }

    if (req.method === 'DELETE') {
      const { id } = req.query || {};
      if (!id) return res.status(400).json({ error: 'ID is required' });
      const { error } = await supabase.from('payments').delete().eq('id', id);
      if (error) throw error;
      return res.status(200).json({ success: true });
    }

    if (req.method === 'POST') {
      const transactions = req.body?.transactions;
      if (!transactions || !Array.isArray(transactions)) {
        return res.status(400).json({ error: 'Invalid payload' });
      }
      const uniqueTransactions = deduplicateBySourceHash(transactions);
      if (uniqueTransactions.length > 0) {
        const { error } = await supabase
          .from('payments')
          .upsert(uniqueTransactions, { onConflict: 'source_hash' });
        if (error) throw error;
      }
      return res.status(200).json({ success: true, count: uniqueTransactions.length });
    }

    const {
      search,
      month,
      start_date,
      end_date,
      profile_id,
      transaction_id,
      min_amount,
      max_amount,
      limit,
      offset,
      sort_by,
      sort_dir,
    } = req.query || {};

    let query = supabase.from('payments').select('*', { count: 'exact' });

    const sortField = ['date', 'amount', 'recipient_name'].includes(sort_by) ? sort_by : 'date';
    const isAsc = sort_dir === 'asc';

    if (sortField === 'date') {
      query = query
        .order('date', { ascending: isAsc, nullsFirst: false })
        .order('time', { ascending: isAsc, nullsFirst: false });
    } else {
      query = query
        .order(sortField, { ascending: isAsc, nullsFirst: false })
        .order('date', { ascending: false })
        .order('time', { ascending: false });
    }

    if (transaction_id) {
      query = query.eq('transaction_id', transaction_id);
    }

    const sanitizedSearch = search ? sanitizePostgrestSearch(search) : '';
    if (sanitizedSearch) {
      query = query.or(
        `recipient_name.ilike.%${sanitizedSearch}%,upi_id.ilike.%${sanitizedSearch}%,remarks.ilike.%${sanitizedSearch}%`
      );
    }

    const monthRange = !start_date || !end_date ? getMonthDateRange(month) : null;
    if (start_date && end_date) {
      query = query.gte('date', start_date).lte('date', end_date);
    } else if (monthRange) {
      query = query.gte('date', monthRange.start).lte('date', monthRange.end);
    }

    if (profile_id) {
      query = query.eq('profile_id', profile_id);
    }

    const parsedMin = min_amount !== undefined && min_amount !== '' ? parseFloat(min_amount) : NaN;
    if (Number.isFinite(parsedMin)) {
      query = query.gte('amount', parsedMin);
    }
    const parsedMax = max_amount !== undefined && max_amount !== '' ? parseFloat(max_amount) : NaN;
    if (Number.isFinite(parsedMax)) {
      query = query.lte('amount', parsedMax);
    }

    let pageLimit = parseInt(limit, 10) || 20;
    if (pageLimit > 100) pageLimit = 100;
    if (pageLimit < 1) pageLimit = 20;

    let pageOffset = parseInt(offset, 10) || 0;
    if (pageOffset < 0) pageOffset = 0;

    query = query.range(pageOffset, pageOffset + pageLimit - 1);

    const { data, error, count } = await query;
    if (error) {
      console.error('Supabase query error:', error.message);
      return res.status(500).json({ error: error.message });
    }

    const rpcParams = {};
    if (transaction_id) rpcParams.transaction_id_param = transaction_id;
    if (start_date) rpcParams.start_date_param = start_date;
    if (end_date) rpcParams.end_date_param = end_date;
    if (profile_id) rpcParams.profile_param = profile_id;
    if (monthRange) {
      rpcParams.start_date_param = monthRange.start;
      rpcParams.end_date_param = monthRange.end;
    }
    if (sanitizedSearch) {
      rpcParams.search_param = sanitizedSearch;
    }

    const { data: analyticsData, error: analyticsError } = await supabase.rpc(
      'get_payment_analytics',
      rpcParams
    );

    if (analyticsError && analyticsError.message.includes('Could not find the function')) {
      console.warn(
        'RPC get_payment_analytics not found. Please run the SQL script in your Supabase dashboard.'
      );
      return res.status(200).json({
        payments: data,
        totalCount: count,
        analytics: {
          totalPayments: count,
          totalAmount: 0,
          thisMonthTotal: 0,
          needsReviewCount: 0,
          topRecipients: [],
          rpcMissing: true,
        },
      });
    } else if (analyticsError) {
      throw new Error(analyticsError.message);
    }

    return res.status(200).json({
      payments: data,
      totalCount: count,
      analytics: {
        totalPayments: count,
        totalAmount: analyticsData?.totalAmount || 0,
        thisMonthTotal: analyticsData?.thisMonthTotal || 0,
        needsReviewCount: analyticsData?.needsReviewCount || 0,
        topRecipients: analyticsData?.topRecipients || [],
      },
    });
  } catch (err) {
    console.error('API Error:', err.message);
    return res.status(500).json({ error: err.message });
  }
}

async function handlePut(req, res, supabase) {
  try {
    const { id, amount, date, time, recipient_name, upi_id, account_number, remarks } =
      req.body || {};

    if (!id) {
      return res.status(400).json({ error: 'Payment ID is required' });
    }

    const updates = {};
    if (amount !== undefined) {
      if (amount === '') {
        updates.amount = null;
      } else {
        const parsed = parseFloat(amount);
        if (!Number.isFinite(parsed)) {
          return res.status(400).json({ error: 'Invalid numeric amount' });
        }
        updates.amount = parsed;
      }
    }
    if (date !== undefined) updates.date = date === '' ? null : date;
    if (time !== undefined) updates.time = time === '' ? null : time;
    if (recipient_name !== undefined) {
      updates.recipient_name = recipient_name === '' ? null : recipient_name;
    }
    if (upi_id !== undefined) updates.upi_id = upi_id === '' ? null : upi_id;
    if (account_number !== undefined) {
      updates.account_number = account_number === '' ? null : account_number;
    }
    if (remarks !== undefined) updates.remarks = remarks === '' ? null : remarks;

    const { error: fetchErr } = await supabase.from('payments').select('id').eq('id', id).single();
    if (fetchErr) {
      return res.status(404).json({ error: 'Payment not found' });
    }

    const { data, error } = await supabase
      .from('payments')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;

    return res.status(200).json({ payment: data });
  } catch (err) {
    console.error('API Error:', err.message);
    return res.status(500).json({ error: err.message });
  }
}
