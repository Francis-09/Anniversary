const { Pool } = require('pg');

const NAME_MAX_LENGTH = 40;
const MESSAGE_MAX_LENGTH = 500;
const DEFAULT_AUTHOR = 'With Love';

class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
    this.statusCode = 400;
  }
}

function resolveSslConfig(connectionString) {
  try {
    const parsed = new URL(connectionString);
    const hasSslMode = parsed.searchParams.has('sslmode');
    const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
    if (!hasSslMode && !isLocalHost) {
      return { rejectUnauthorized: false };
    }
  } catch {
    // Let pg handle non-standard connection strings directly.
  }
  return undefined;
}

function mapNoteRow(row) {
  return {
    id: String(row.id),
    name: row.name,
    message: row.message,
    createdAt: row.created_at instanceof Date
      ? row.created_at.toISOString()
      : String(row.created_at),
  };
}

/**
 * Create a Postgres-backed keepsake notes store when DATABASE_URL is configured.
 * Returns null if no connection string is provided.
 */
function createDatabase(connectionString) {
  const trimmed = typeof connectionString === 'string' ? connectionString.trim() : '';
  if (!trimmed) return null;

  const ssl = resolveSslConfig(trimmed);
  const pool = new Pool({
    connectionString: trimmed,
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    ...(ssl ? { ssl } : {}),
  });

  // Neon auto-suspends idle compute, which closes idle pool clients.
  pool.on('error', (err) => {
    console.error('Postgres pool idle client error:', err.message);
  });

  let schemaPromise = null;

  async function ensureSchema() {
    if (!schemaPromise) {
      schemaPromise = pool.query(`
        CREATE TABLE IF NOT EXISTS keepsake_notes (
          id BIGSERIAL PRIMARY KEY,
          name VARCHAR(${NAME_MAX_LENGTH}) NOT NULL DEFAULT '${DEFAULT_AUTHOR}',
          message VARCHAR(${MESSAGE_MAX_LENGTH}) NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `).catch((err) => {
        schemaPromise = null;
        throw err;
      });
    }
    return schemaPromise;
  }

  async function listNotes() {
    await ensureSchema();
    const { rows } = await pool.query(`
      SELECT id, name, message, created_at
      FROM keepsake_notes
      ORDER BY created_at DESC, id DESC
      LIMIT 500;
    `);
    return rows.map(mapNoteRow);
  }

  async function createNote({ name, message }) {
    if (name !== undefined && name !== null && typeof name !== 'string') {
      throw new ValidationError('Author name must be text.');
    }
    if (typeof message !== 'string') {
      throw new ValidationError('Write a brief note before sealing...');
    }

    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanMessage = message.trim();

    if (cleanName.length > NAME_MAX_LENGTH) {
      throw new ValidationError(`Author name must be ${NAME_MAX_LENGTH} characters or fewer.`);
    }
    if (!cleanMessage) {
      throw new ValidationError('Write a brief note before sealing...');
    }
    if (cleanMessage.length > MESSAGE_MAX_LENGTH) {
      throw new ValidationError(`Notes must be ${MESSAGE_MAX_LENGTH} characters or fewer.`);
    }

    await ensureSchema();
    const { rows } = await pool.query(
      `
        INSERT INTO keepsake_notes (name, message)
        VALUES ($1, $2)
        RETURNING id, name, message, created_at;
      `,
      [cleanName || DEFAULT_AUTHOR, cleanMessage]
    );
    return mapNoteRow(rows[0]);
  }

  async function ping() {
    await pool.query('SELECT 1;');
  }

  async function close() {
    await pool.end();
  }

  return {
    ensureSchema,
    listNotes,
    createNote,
    ping,
    close,
  };
}

module.exports = {
  createDatabase,
  ValidationError,
};
