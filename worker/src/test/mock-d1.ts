type Row = Record<string, unknown>;

interface TableState {
  rows: Row[];
}

function parseInsert(sql: string): { table: string; columns: string[] } | null {
  const match = sql.match(/INSERT INTO\s+(\w+)\s*\(([^)]+)\)/i);
  if (!match) return null;
  return {
    table: match[1],
    columns: match[2].split(',').map((column) => column.trim()),
  };
}

function parseUpdate(sql: string): { table: string } | null {
  const match = sql.match(/UPDATE\s+(\w+)/i);
  return match ? { table: match[1] } : null;
}

function queryWorkers(sql: string, tables: Map<string, TableState>, params: unknown[]): Row[] {
  const workers = tables.get('workers')?.rows ?? [];
  const versions = tables.get('worker_versions')?.rows ?? [];
  const profiles = tables.get('price_profiles')?.rows ?? [];
  const executableOnly = /wv\.executable = 1/i.test(sql);
  const workerId = /AND w\.id = \?/i.test(sql) ? String(params[0]) : null;

  return workers
    .filter((worker) => worker.visibility === 'official' && worker.status === 'published')
    .filter((worker) => (workerId ? worker.id === workerId : true))
    .flatMap((worker) => {
      const version = versions.find(
        (entry) => entry.worker_id === worker.id && entry.published_at != null,
      );
      if (!version) return [];
      if (executableOnly && version.executable !== 1) return [];

      const profile = profiles.find((entry) => entry.key === version.price_profile_key);
      return [
        {
          id: worker.id,
          title: worker.title,
          display_name_en: worker.display_name_en,
          modality: worker.modality,
          tier: worker.tier,
          output_type: worker.output_type,
          catalog_tier: worker.catalog_tier,
          version: version.version,
          price_profile_key: version.price_profile_key,
          route_tier: version.route_tier,
          executable: version.executable,
          capability: profile?.capability ?? null,
          fixed_credits: profile?.fixed_credits_per_unit ?? null,
          minimum_credits: profile?.minimum_credits ?? null,
        },
      ];
    })
    .sort((left, right) => String(left.id).localeCompare(String(right.id)));
}

function queryCrews(sql: string, tables: Map<string, TableState>, params: unknown[]): Row[] {
  const crews = tables.get('crews')?.rows ?? [];
  const versions = tables.get('crew_versions')?.rows ?? [];
  const steps = tables.get('crew_steps')?.rows ?? [];
  const executableOnly = /c\.executable = 1/i.test(sql);
  const crewId = /WHERE c\.id = \?/i.test(sql) ? String(params[0]) : null;

  return crews
    .filter((crew) => crew.status === 'published')
    .filter((crew) => (crewId ? crew.id === crewId : true))
    .flatMap((crew) => {
      if (executableOnly && crew.executable !== 1) return [];
      const version = versions.find(
        (entry) => entry.crew_id === crew.id && entry.published_at != null,
      );
      if (!version) return [];

      const stepCount = steps.filter((step) => step.crew_version_id === version.id).length;
      return [
        {
          id: crew.id,
          title: crew.title,
          title_en: crew.title_en,
          executable: crew.executable,
          output_artifact_type: crew.output_artifact_type,
          estimated_credits_standard: crew.estimated_credits_standard,
          version: version.version,
          step_count: stepCount,
        },
      ];
    })
    .sort((left, right) => String(left.id).localeCompare(String(right.id)));
}

function queryCrewSteps(tables: Map<string, TableState>, crewId: string): Row[] {
  const versions = tables.get('crew_versions')?.rows ?? [];
  const steps = tables.get('crew_steps')?.rows ?? [];
  const workerVersions = tables.get('worker_versions')?.rows ?? [];
  const workers = tables.get('workers')?.rows ?? [];
  const profiles = tables.get('price_profiles')?.rows ?? [];

  const version = versions.find((entry) => entry.crew_id === crewId && entry.published_at != null);
  if (!version) return [];

  return steps
    .filter((step) => step.crew_version_id === version.id)
    .map((step) => {
      const workerVersion = workerVersions.find((entry) => entry.id === step.worker_version_id);
      const worker = workers.find((entry) => entry.id === workerVersion?.worker_id);
      const profile = profiles.find((entry) => entry.key === workerVersion?.price_profile_key);
      return {
        step_order: step.step_order,
        worker_id: worker?.id,
        worker_title: worker?.title,
        fixed_credits: profile?.fixed_credits_per_unit ?? null,
        minimum_credits: profile?.minimum_credits ?? null,
      };
    })
    .sort((left, right) => Number(left.step_order) - Number(right.step_order));
}

function querySessions(sql: string, tables: Map<string, TableState>, params: unknown[]): Row[] {
  const sessions = tables.get('sessions')?.rows ?? [];
  const users = tables.get('users')?.rows ?? [];
  const profiles = tables.get('studio_profiles')?.rows ?? [];
  let paramIndex = 0;
  const tokenHash = /s\.token_hash = \?/i.test(sql) ? params[paramIndex++] : null;
  const expiresAfter = /s\.expires_at > \?/i.test(sql) ? String(params[paramIndex++]) : null;

  return sessions
    .map((session) => {
      const user = users.find((entry) => entry.id === session.user_id);
      const profile = profiles.find((entry) => entry.user_id === session.user_id);
      const joined: Row = {
        ...session,
        session_id: session.id,
        email: user?.email,
        display_name: user?.display_name,
        avatar_url: user?.avatar_url,
        created_at: user?.created_at,
        locale: profile?.locale,
        status: user?.status,
      };
      return joined;
    })
    .filter((row) => {
      if (tokenHash != null && row.token_hash !== tokenHash) return false;
      if (expiresAfter != null && !(String(row.expires_at) > expiresAfter)) return false;
      if (/s\.revoked_at IS NULL/i.test(sql) && row.revoked_at != null) return false;
      if (/u\.status = 'active'/i.test(sql) && row.status !== 'active') return false;
      return true;
    })
    .map((row) => {
      if (sql.includes('AS session_id')) {
        return {
          session_id: row.id,
          user_id: row.user_id,
          expires_at: row.expires_at,
          email: row.email,
          display_name: row.display_name,
          avatar_url: row.avatar_url,
          created_at: row.created_at,
          locale: row.locale,
        };
      }
      return row;
    });
}

function queryWallets(sql: string, tables: Map<string, TableState>, params: unknown[]): Row[] {
  const wallets = tables.get('wallets')?.rows ?? [];
  const userId = /WHERE user_id = \?/i.test(sql) ? String(params[0]) : null;
  return wallets
    .filter((wallet) => (userId ? wallet.user_id === userId : true))
    .map((wallet) => ({
      user_id: wallet.user_id,
      balance_credits: wallet.balance_credits,
      reserved_credits: wallet.reserved_credits,
      revision: wallet.revision,
    }));
}

function queryLedgerEntries(sql: string, tables: Map<string, TableState>, params: unknown[]): Row[] {
  const entries = tables.get('ledger_entries')?.rows ?? [];
  const tasks = tables.get('tasks')?.rows ?? [];
  const crews = tables.get('crews')?.rows ?? [];
  let paramIndex = 0;
  const userId = /(?:le\.)?user_id = \?/i.test(sql) ? String(params[paramIndex++]) : null;
  const cursor = /(?:le\.)?created_at < \?/i.test(sql) ? String(params[paramIndex++]) : null;
  const entryType = /entry_type = \?/i.test(sql) ? String(params[paramIndex++]) : null;
  const referenceType = /reference_type = \?/i.test(sql) ? String(params[paramIndex++]) : null;
  const referenceId = /reference_id = \?/i.test(sql) ? String(params[paramIndex++]) : null;
  const enrich = /LEFT JOIN tasks/i.test(sql) || /AS task_id/i.test(sql);

  const filtered = entries
    .filter((entry) => {
      if (userId != null && entry.user_id !== userId) return false;
      if (cursor != null && String(entry.created_at) >= cursor) return false;
      if (entryType != null && entry.entry_type !== entryType) return false;
      if (referenceType != null && entry.reference_type !== referenceType) return false;
      if (referenceId != null && entry.reference_id !== referenceId) return false;
      return true;
    })
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

  const limited = /LIMIT 50/i.test(sql) ? filtered.slice(0, 50) : filtered;

  return limited.map((entry) => {
    const base: Row = {
      id: entry.id,
      entry_type: entry.entry_type,
      amount_credits: entry.amount_credits,
      balance_after_credits: entry.balance_after_credits,
      created_at: entry.created_at,
    };

    if (!enrich) return base;

    const isTask = entry.reference_type === 'task';
    const task = isTask
      ? tasks.find((row) => row.id === entry.reference_id && row.user_id === entry.user_id)
      : undefined;
    const crew = task ? crews.find((row) => row.id === task.source_id) : undefined;

    return {
      ...base,
      reference_type: entry.reference_type ?? null,
      reference_id: entry.reference_id ?? null,
      task_id: isTask ? entry.reference_id ?? null : null,
      crew_id: task?.source_id ?? null,
      crew_title: crew?.title ?? null,
      crew_title_en: crew?.title_en ?? null,
    };
  });
}

function queryUsers(sql: string, tables: Map<string, TableState>, params: unknown[]): Row[] {
  const users = tables.get('users')?.rows ?? [];
  const profiles = tables.get('studio_profiles')?.rows ?? [];
  const email = /u\.email = \?/i.test(sql) ? String(params[0]) : null;

  return users
    .filter((user) => {
      if (email != null && user.email !== email) return false;
      if (/u\.status = 'active'/i.test(sql) && user.status !== 'active') return false;
      return true;
    })
    .map((user) => {
      const profile = profiles.find((entry) => entry.user_id === user.id);
      return {
        id: user.id,
        email: user.email,
        display_name: user.display_name,
        avatar_url: user.avatar_url,
        created_at: user.created_at,
        locale: profile?.locale,
      };
    });
}

function queryPromotionalPolicies(
  sql: string,
  tables: Map<string, TableState>,
  params: unknown[],
): Row[] {
  const policies = tables.get('promotional_credit_policies')?.rows ?? [];
  const policyKey = /policy_key = \?/i.test(sql) ? String(params[0]) : null;

  return policies
    .filter((policy) => {
      if (policyKey != null && policy.policy_key !== policyKey) return false;
      if (/status = 'active'/i.test(sql) && policy.status !== 'active') return false;
      return true;
    })
    .map((policy) => ({
      id: policy.id,
      amount_credits: policy.amount_credits,
      entry_type: policy.entry_type,
    }));
}

function executeQuery(sql: string, tables: Map<string, TableState>, params: unknown[]): Row[] {
  if (sql.includes('FROM workers w') && sql.includes('INNER JOIN worker_versions wv')) {
    return queryWorkers(sql, tables, params);
  }

  if (sql.includes('FROM crews c') && sql.includes('INNER JOIN crew_versions cv') && sql.includes('GROUP BY c.id')) {
    return queryCrews(sql, tables, params);
  }

  if (
    sql.includes('FROM crews c') &&
    sql.includes('INNER JOIN crew_steps cs') &&
    sql.includes('INNER JOIN worker_versions wv')
  ) {
    const crewId = /WHERE c\.id = \?/i.test(sql) ? String(params[0]) : null;
    return crewId ? queryCrewSteps(tables, crewId) : [];
  }

  if (sql.includes('FROM sessions s')) {
    return querySessions(sql, tables, params);
  }

  if (sql.includes('FROM wallets')) {
    return queryWallets(sql, tables, params);
  }

  if (sql.includes('FROM ledger_entries')) {
    return queryLedgerEntries(sql, tables, params);
  }

  if (sql.includes('FROM users u') && sql.includes('studio_profiles sp')) {
    return queryUsers(sql, tables, params);
  }

  if (sql.includes('FROM promotional_credit_policies')) {
    return queryPromotionalPolicies(sql, tables, params);
  }

  return [];
}

export interface MockD1 extends D1Database {
  tables: Map<string, TableState>;
}

export function createMockD1(seed?: Record<string, Row[]>): MockD1 {
  const tables = new Map<string, TableState>();

  for (const [table, rows] of Object.entries(seed ?? {})) {
    tables.set(table, { rows: rows.map((row) => ({ ...row })) });
  }

  const db = {
    tables,
    prepare(sql: string) {
      let boundParams: unknown[] = [];
      const normalized = sql.replace(/\s+/g, ' ').trim();

      const statement = {
        bind(...params: unknown[]) {
          boundParams = params;
          return statement;
        },
        async first<T>(): Promise<T | null> {
          const rows = executeQuery(normalized, tables, boundParams);
          return (rows[0] as T | undefined) ?? null;
        },
        async all<T>(): Promise<{ results: T[] }> {
          const rows = executeQuery(normalized, tables, boundParams);
          return { results: rows as T[] };
        },
        async run(): Promise<{ success: true }> {
          const insert = parseInsert(normalized);
          if (insert) {
            const table = tables.get(insert.table) ?? { rows: [] };
            const row: Row = {};
            insert.columns.forEach((column, index) => {
              row[column] = boundParams[index];
            });
            table.rows.push(row);
            tables.set(insert.table, table);
            return { success: true };
          }

          const update = parseUpdate(normalized);
          if (update) {
            const table = tables.get(update.table);
            if (!table) return { success: true };

            table.rows = table.rows.map((row) => {
              if (normalized.includes('UPDATE sessions') && normalized.includes('WHERE id = ?')) {
                const sessionId = boundParams[boundParams.length - 1];
                if (row.id !== sessionId) return row;
                if (normalized.includes('SET revoked_at = ?')) {
                  return { ...row, revoked_at: boundParams[0] };
                }
                if (normalized.includes('SET last_seen_at = ?')) {
                  return { ...row, last_seen_at: boundParams[0] };
                }
              }

              if (normalized.includes('UPDATE wallets')) {
                const userId = boundParams[boundParams.length - 2];
                const expectedRevision = boundParams[boundParams.length - 1];
                if (row.user_id !== userId || row.revision !== expectedRevision) {
                  return row;
                }
                return {
                  ...row,
                  balance_credits: boundParams[0],
                  reserved_credits: boundParams[1],
                  revision: boundParams[2],
                  updated_at: boundParams[3],
                };
              }

              return row;
            });

            return { success: true };
          }

          return { success: true };
        },
      };

      return statement;
    },
    async batch(statements: Array<{ run: () => Promise<{ success: true }> }>) {
      const results = [];
      for (const statement of statements) {
        results.push(await statement.run());
      }
      return results;
    },
  };

  return db as MockD1;
}

export function createMockKv(): KVNamespace {
  const store = new Map<string, string>();

  return {
    async get(key: string) {
      return store.get(key) ?? null;
    },
    async put(key: string, value: string) {
      store.set(key, value);
    },
    async delete(key: string) {
      store.delete(key);
    },
  } as unknown as KVNamespace;
}

export function getMockTableRows(db: MockD1, table: string): Row[] {
  return [...(db.tables.get(table)?.rows ?? [])];
}
