const express = require('express');
const session = require('express-session');
const cors = require('cors');
const path = require('path');
const { initDatabase, getDb } = require('./database');
const auth = require('./auth');
const predictions = require('./predictions');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, '..', 'public')));

// Configuration de la session
app.use(session({
  secret: 'dxme-predict-secret-key-2024',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: false,
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000 // 24 heures
  }
}));

// Middleware pour obtenir l'IP du client
const getClientIP = (req) => {
  return req.headers['x-forwarded-for']?.split(',')[0] || 
         req.headers['x-real-ip'] || 
         req.connection?.remoteAddress || 
         req.socket?.remoteAddress || 
         'unknown';
};

// Helper pour accéder à la DB
const db = () => getDb();

// ============================================
// ROUTES PUBLIQUES
// ============================================

// Page d'accueil - Connexion client
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// Vérification du mode maintenance
app.get('/api/status', (req, res) => {
  const dbRef = db();
  const maintenance = dbRef.prepare('SELECT value FROM settings WHERE key = ?').get('maintenance_mode');
  res.json({ 
    maintenance: maintenance?.value === 'true',
    timestamp: new Date().toISOString()
  });
});

// ============================================
// AUTHENTIFICATION CLIENT
// ============================================

// Connexion client
app.post('/api/client/login', async (req, res) => {
  try {
    const { code } = req.body;
    const clientIP = getClientIP(req);
    const dbRef = db();

    if (!code) {
      return res.status(400).json({ success: false, message: 'Code d\'accès requis' });
    }

    // Vérifier le mode maintenance
    const maintenance = dbRef.prepare('SELECT value FROM settings WHERE key = ?').get('maintenance_mode');
    if (maintenance?.value === 'true') {
      return res.status(503).json({ success: false, message: 'Site en maintenance. Réessayez plus tard.' });
    }

    // Vérifier les tentatives échouées pour cette IP
    const failedAttempt = dbRef.prepare(`
      SELECT * FROM failed_attempts 
      WHERE ip_address = ? 
      AND attempt_count >= 3 
      AND (blocked_until IS NULL OR blocked_until > datetime('now'))
    `).get(clientIP);

    if (failedAttempt) {
      return res.status(429).json({ 
        success: false, 
        message: 'Trop de tentatives. Veuillez patienter 30 minutes.' 
      });
    }

    // Rechercher le code dans la base de données
    const accessCode = dbRef.prepare(`
      SELECT * FROM access_codes 
      WHERE code = ? AND is_active = 1
    `).get(code);

    if (!accessCode) {
      // Enregistrer la tentative échouée
      auth.recordFailedAttempt(dbRef, clientIP);
      return res.status(401).json({ success: false, message: 'Code d\'accès invalide' });
    }

    // Vérifier si le code a expiré
    if (new Date(accessCode.expires_at) < new Date()) {
      return res.status(401).json({ success: false, message: 'Code d\'accès expiré' });
    }

    // Vérifier la liaison IP
    if (accessCode.ip_address && accessCode.ip_address !== clientIP) {
      return res.status(403).json({ 
        success: false, 
        message: 'Ce code est déjà utilisé depuis un autre appareil' 
      });
    }

    // Première connexion - lier l'IP
    if (!accessCode.ip_address) {
      dbRef.prepare('UPDATE access_codes SET ip_address = ?, is_used = 1 WHERE id = ?')
        .run(clientIP, accessCode.id);
    }

    // Créer la session client
    req.session.client = {
      id: accessCode.id,
      code: code.substring(0, 4) + '****',
      connectedAt: new Date().toISOString()
    };

    // Nettoyer les tentatives échouées
    dbRef.prepare('DELETE FROM failed_attempts WHERE ip_address = ?').run(clientIP);

    res.json({ success: true, message: 'Connexion réussie' });

  } catch (error) {
    console.error('Erreur login client:', error);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// Déconnexion client
app.post('/api/client/logout', (req, res) => {
  req.session.destroy();
  res.json({ success: true });
});

// Vérifier session client
app.get('/api/client/check', (req, res) => {
  if (req.session.client) {
    res.json({ authenticated: true, client: req.session.client });
  } else {
    res.json({ authenticated: false });
  }
});

// ============================================
// AUTHENTIFICATION ADMIN
// ============================================

// Page de connexion admin
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'admin-login.html'));
});

// Connexion admin
app.post('/api/admin/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const dbRef = db();

    if (!username || !password) {
      return res.status(400).json({ success: false, message: 'Identifiants requis' });
    }

    // Vérifier les identifiants admin
    const admin = dbRef.prepare('SELECT * FROM admin_users WHERE username = ?').get(username);

    if (!admin) {
      return res.status(401).json({ success: false, message: 'Identifiants invalides' });
    }

    // Vérifier le mot de passe
    const bcrypt = require('bcryptjs');
    const validPassword = bcrypt.compareSync(password, admin.password);

    if (!validPassword) {
      return res.status(401).json({ success: false, message: 'Mot de passe incorrect' });
    }

    // Créer la session admin
    req.session.admin = {
      id: admin.id,
      username: admin.username,
      loggedInAt: new Date().toISOString()
    };

    res.json({ success: true, message: 'Connexion admin réussie' });

  } catch (error) {
    console.error('Erreur login admin:', error);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// Vérifier session admin
app.get('/api/admin/check', (req, res) => {
  if (req.session.admin) {
    res.json({ authenticated: true, admin: req.session.admin });
  } else {
    res.json({ authenticated: false });
  }
});

// Déconnexion admin
app.post('/api/admin/logout', (req, res) => {
  req.session.destroy();
  res.json({ success: true });
});

// Middleware de protection admin
const requireAdmin = (req, res, next) => {
  if (!req.session.admin) {
    return res.status(401).json({ success: false, message: 'Accès refusé' });
  }
  next();
};

// ============================================
// ROUTES ADMIN - GESTION DES CODES
// ============================================

// Générer des codes d'accès
app.post('/api/admin/generate-codes', requireAdmin, (req, res) => {
  try {
    const { count, validityMinutes } = req.body;
    const dbRef = db();

    if (!count || count < 1 || count > 100) {
      return res.status(400).json({ success: false, message: 'Nombre de codes invalide (1-100)' });
    }

    const validityMinutesNum = parseInt(validityMinutes);
    if (isNaN(validityMinutesNum) || validityMinutesNum < 60) {
      return res.status(400).json({ success: false, message: 'La validité minimum est de 60 minutes (1h)' });
    }

    const codes = auth.generateAccessCodes(dbRef, count, validityMinutesNum);

    res.json({ 
success: true, 
      message: `${count} codes générés avec succès`,
      codes: codes
    });

  } catch (error) {
    console.error('Erreur génération codes:', error);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// Liste des codes d'accès
app.get('/api/admin/codes', requireAdmin, (req, res) => {
  try {
    const dbRef = db();
    const codes = dbRef.prepare(`
      SELECT id, code, ip_address, is_used, created_at, expires_at, is_active,
        CASE 
          WHEN expires_at < datetime('now') THEN 'expired'
          WHEN is_active = 0 THEN 'revoked'
          WHEN ip_address IS NOT NULL THEN 'active'
          ELSE 'available'
        END as status
      FROM access_codes 
      ORDER BY created_at DESC
      LIMIT 100
    `).all();

    res.json({ success: true, codes });

  } catch (error) {
    console.error('Erreur liste codes:', error);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// Révoquer un code
app.post('/api/admin/revoke-code', requireAdmin, (req, res) => {
  try {
    const { codeId } = req.body;
    const dbRef = db();

    dbRef.prepare('UPDATE access_codes SET is_active = 0 WHERE id = ?').run(codeId);

    res.json({ success: true, message: 'Code révoqué' });

  } catch (error) {
    console.error('Erreur révocation:', error);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// ============================================
// ROUTES ADMIN - GESTION DES PRONOSTICS
// ============================================

// Liste des pronostics
app.get('/api/admin/predictions', requireAdmin, (req, res) => {
  try {
    const dbRef = db();
    const predList = dbRef.prepare(`
      SELECT * FROM predictions ORDER BY match_datetime DESC LIMIT 50
    `).all();

    res.json({ success: true, predictions: predList });

  } catch (error) {
    console.error('Erreur liste prédictions:', error);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// Créer un pronostic
app.post('/api/admin/predictions', requireAdmin, (req, res) => {
  try {
    const dbRef = db();
    const { 
      home_team, away_team, match_datetime, competition,
      home_odds, draw_odds, away_odds,
      predicted_score, confidence, analysis
    } = req.body;

    if (!home_team || !away_team || !match_datetime) {
      return res.status(400).json({ success: false, message: 'Données incomplètes' });
    }

    // Créer le pronostic
    const result = dbRef.prepare(`
      INSERT INTO predictions (
        home_team, away_team, match_datetime, competition,
        home_odds, draw_odds, away_odds,
        predicted_score, confidence, analysis
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      home_team, away_team, match_datetime, competition || null,
      home_odds || null, draw_odds || null, away_odds || null,
      predicted_score || null, confidence || 3, analysis || null
    );

    // Générer les données de match (simulation pour démonstration)
    predictions.generateMatchData(dbRef, result.lastInsertRowid, home_team, away_team);

    res.json({ 
      success: true, 
      message: 'Pronostic créé',
      id: result.lastInsertRowid
    });

  } catch (error) {
    console.error('Erreur création prédiction:', error);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// Mettre à jour un pronostic
app.put('/api/admin/predictions/:id', requireAdmin, (req, res) => {
  try {
    const dbRef = db();
    const { id } = req.params;
    const { 
      home_team, away_team, match_datetime, competition,
      home_odds, draw_odds, away_odds,
      predicted_score, confidence, analysis, status
    } = req.body;

    dbRef.prepare(`
      UPDATE predictions SET
        home_team = ?, away_team = ?, match_datetime = ?, competition = ?,
        home_odds = ?, draw_odds = ?, away_odds = ?,
        predicted_score = ?, confidence = ?, analysis = ?, status = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      home_team, away_team, match_datetime, competition,
      home_odds, draw_odds, away_odds,
      predicted_score, confidence, analysis, status, id
    );

    res.json({ success: true, message: 'Pronostic mis à jour' });

  } catch (error) {
    console.error('Erreur mise à jour:', error);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// Supprimer un pronostic
app.delete('/api/admin/predictions/:id', requireAdmin, (req, res) => {
  try {
    const dbRef = db();
    const { id } = req.params;

    dbRef.prepare('DELETE FROM match_data WHERE prediction_id = ?').run(id);
    dbRef.prepare('DELETE FROM predictions WHERE id = ?').run(id);

    res.json({ success: true, message: 'Pronostic supprimé' });

  } catch (error) {
    console.error('Erreur suppression:', error);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// ============================================
// ROUTES ADMIN - PARAMÈTRES
// ============================================

// Obtenir le mode maintenance
app.get('/api/admin/maintenance', requireAdmin, (req, res) => {
  try {
    const dbRef = db();
    const maintenance = dbRef.prepare('SELECT value FROM settings WHERE key = ?').get('maintenance_mode');
    res.json({ success: true, maintenance: maintenance?.value === 'true' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// Basculer le mode maintenance
app.post('/api/admin/maintenance', requireAdmin, (req, res) => {
  try {
    const dbRef = db();
    const { enabled } = req.body;

    dbRef.prepare('UPDATE settings SET value = ? WHERE key = ?')
      .run(enabled ? 'true' : 'false', 'maintenance_mode');

    res.json({ success: true, message: enabled ? 'Mode maintenance activé' : 'Mode maintenance désactivé' });

  } catch (error) {
    console.error('Erreur maintenance:', error);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// Statistiques
app.get('/api/admin/stats', requireAdmin, (req, res) => {
  try {
    const dbRef = db();
    const totalCodes = dbRef.prepare('SELECT COUNT(*) as count FROM access_codes').get();
    const activeCodes = dbRef.prepare('SELECT COUNT(*) as count FROM access_codes WHERE is_active = 1 AND expires_at > datetime("now")').get();
    const usedCodes = dbRef.prepare('SELECT COUNT(*) as count FROM access_codes WHERE ip_address IS NOT NULL').get();
    const totalPredictions = dbRef.prepare('SELECT COUNT(*) as count FROM predictions').get();
    const pendingPredictions = dbRef.prepare('SELECT COUNT(*) as count FROM predictions WHERE status = "pending"').get();

    res.json({
      success: true,
      stats: {
        totalCodes: totalCodes?.count || 0,
        activeCodes: activeCodes?.count || 0,
        usedCodes: usedCodes?.count || 0,
        totalPredictions: totalPredictions?.count || 0,
        pendingPredictions: pendingPredictions?.count || 0
      }
    });

  } catch (error) {
    console.error('Erreur stats:', error);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// ============================================
// ROUTES CLIENT - PRONOSTICS
// ============================================

// Liste des pronostics pour les clients
app.get('/api/predictions', (req, res) => {
  try {
    const dbRef = db();
    
    // Vérifier si client connecté
    if (!req.session.client) {
      return res.status(401).json({ success: false, message: 'Authentification requise' });
    }

    const predList = dbRef.prepare(`
      SELECT * FROM predictions 
      WHERE status != 'cancelled'
      ORDER BY match_datetime ASC
    `).all();

    // Ajouter les données de match pour chaque pronostic
    const predictionsWithData = predList.map(pred => {
      const matchData = dbRef.prepare(`
        SELECT * FROM match_data WHERE prediction_id = ?
      `).all(pred.id);

      return {
        ...pred,
        match_data: matchData
      };
    });

    res.json({ success: true, predictions: predictionsWithData });

  } catch (error) {
    console.error('Erreur prédictions client:', error);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// ============================================
// ROUTES ADMIN - PANEL
// ============================================

app.get('/admin-panel', (req, res) => {
  if (!req.session.admin) {
    return res.redirect('/admin');
  }
  res.sendFile(path.join(__dirname, '..', 'public', 'admin-panel.html'));
});

// ============================================
// PAGE MAINTENANCE
// ============================================

app.get('/maintenance', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'maintenance.html'));
});

// Redirection si maintenance active
app.use((req, res, next) => {
  if (req.session.admin) return next(); // Admin toujours autorisé
  
  const dbRef = db();
  const maintenance = dbRef.prepare('SELECT value FROM settings WHERE key = ?').get('maintenance_mode');
  if (maintenance?.value === 'true' && !req.path.startsWith('/api')) {
    return res.redirect('/maintenance');
  }
  next();
});

// Démarrage du serveur
async function startServer() {
  try {
    await initDatabase();
    console.log('Base de données initialisée');
    
    app.listen(PORT, () => {
      console.log(`🎯 Dxme Prédict server running on port ${PORT}`);
      console.log(`   Admin login: http://localhost:${PORT}/admin`);
      console.log(`   Client login: http://localhost:${PORT}/`);
    });
  } catch (error) {
    console.error('Erreur démarrage serveur:', error);
    process.exit(1);
  }
}

startServer();
