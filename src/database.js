const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const dbPath = path.join(__dirname, '..', 'database.sqlite');

let db = null;

// Initialiser la base de données
async function initDatabase() {
  const SQL = await initSqlJs();
  
  // Charger la base existante ou créer une nouvelle
  if (fs.existsSync(dbPath)) {
    const fileBuffer = fs.readFileSync(dbPath);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }
  
  // Créer les tables
  db.run(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  
  db.run(`
    CREATE TABLE IF NOT EXISTS access_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      hashed_code TEXT NOT NULL,
      ip_address TEXT,
      is_used INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      expires_at DATETIME NOT NULL,
      is_active INTEGER DEFAULT 1
    )
  `);
  
  db.run(`
    CREATE TABLE IF NOT EXISTS predictions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      home_team TEXT NOT NULL,
      away_team TEXT NOT NULL,
      match_datetime DATETIME NOT NULL,
      competition TEXT,
      home_odds REAL,
      draw_odds REAL,
      away_odds REAL,
      predicted_score TEXT,
      confidence INTEGER DEFAULT 3,
      analysis TEXT,
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  
  db.run(`
    CREATE TABLE IF NOT EXISTS match_data (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      prediction_id INTEGER,
      team TEXT NOT NULL,
      last_5_matches TEXT,
      head_to_head TEXT,
      probable_formation TEXT,
      missing_players TEXT,
      stats TEXT,
      FOREIGN KEY (prediction_id) REFERENCES predictions(id)
    )
  `);
  
  db.run(`
    CREATE TABLE IF NOT EXISTS failed_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ip_address TEXT NOT NULL,
      attempt_count INTEGER DEFAULT 1,
      last_attempt DATETIME DEFAULT CURRENT_TIMESTAMP,
      blocked_until DATETIME
    )
  `);
  
  db.run(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    )
  `);

  // Insertion de l'admin par défaut
  const adminPassword = bcrypt.hashSync('sikaxan3@gmail.com', 10);
  
  const existingAdmin = db.exec("SELECT * FROM admin_users WHERE username = 'Dxme'");
  if (existingAdmin.length === 0 || existingAdmin[0].values.length === 0) {
    db.run("INSERT INTO admin_users (username, password) VALUES (?, ?)", ['Dxme', adminPassword]);
  }

  // Configuration par défaut
  const maintenanceMode = db.exec("SELECT * FROM settings WHERE key = 'maintenance_mode'");
  if (maintenanceMode.length === 0 || maintenanceMode[0].values.length === 0) {
    db.run("INSERT INTO settings (key, value) VALUES (?, ?)", ['maintenance_mode', 'false']);
  }
  
  // Sauvegarder la base
  saveDatabase();
  
  return db;
}

// Sauvegarder la base de données
function saveDatabase() {
  if (db) {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(dbPath, buffer);
  }
}

// Fonctions utilitaires pour sql.js
const dbWrapper = {
  prepare: (sql) => ({
    run: (...params) => {
      db.run(sql, params);
      saveDatabase();
      return { lastInsertRowid: db.exec("SELECT last_insert_rowid()")[0]?.values[0]?.[0] || 0 };
    },
    get: (...params) => {
      const result = db.exec(sql, params);
      if (result.length === 0 || result[0].values.length === 0) return undefined;
      const columns = result[0].columns;
      const values = result[0].values[0];
      const obj = {};
      columns.forEach((col, i) => obj[col] = values[i]);
      return obj;
    },
    all: (...params) => {
      const result = db.exec(sql, params);
      if (result.length === 0) return [];
      const columns = result[0].columns;
      return result[0].values.map(values => {
        const obj = {};
        columns.forEach((col, i) => obj[col] = values[i]);
        return obj;
      });
    }
  }),
  exec: (sql) => {
    db.run(sql);
    saveDatabase();
  }
};

// Exporter l'initialisation
module.exports = {
  initDatabase,
  getDb: () => dbWrapper
};
