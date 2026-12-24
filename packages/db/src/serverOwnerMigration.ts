export const SERVER_OWNER_KEY = 'server_owner'

export const SERVER_OWNER_MIGRATION = `
  INSERT OR IGNORE INTO server_state (key, value, updated_at)
  SELECT '${SERVER_OWNER_KEY}', json_quote(person_id), joined_at
  FROM (
    SELECT m.person_id, 0 AS fallback, w.created_at AS team_at, w.id AS team_id, m.created_at AS joined_at
    FROM workspaces w JOIN members m ON m.workspace_id = w.id AND m.role = 'owner'
    UNION ALL
    SELECT id, 1, created_at, id, created_at FROM people
  )
  ORDER BY fallback, team_at, team_id, joined_at, person_id
  LIMIT 1;
`
