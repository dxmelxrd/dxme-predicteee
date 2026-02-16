# Dxme Prédict - Spécification Technique

## 1. Aperçu du Projet

- **Nom du Projet** : Dxme Prédict
- **Type** : Application Web de Pronostics Sportifs
- **Résumé** : Plateforme premium de prédictions football avec design cyberpunk/futuriste. Accès sécurisé par codes personnels liés à l'adresse IP.
- **Utilisateurs** : Administrateur (Dxme), Clients (parieurs)

## 2. Spécification UI/UX

### Structure des Pages

1. **Page de Connexion** (`/`)
   - Logo "Dxme Prédict" avec effet néon
   - Formulaire de connexion client (mot de passe uniquement)
   - Lien vers connexion admin

2. **Interface Client** (`/dashboard`)
   - Hero section avec match du jour
   - Grille des pronostics disponibles
   - Modal détaillé pour chaque pronostic

3. **Panel Admin** (`/admin`)
   - Tableau de bord statistiques
   - Générateur de codes d'accès
   - Gestion des pronostics
   - Mode maintenance

4. **Page Maintenance** (`/maintenance`)
   - Message stylisé pour les clients
   - Compteur de temps estimé

### Design Visuel

**Palette de Couleurs** :
- Fond principal : `#0B0E14` (Noir profond)
- Fond secondaire : `#151A23` (Bleu nuit foncé)
- Primaire : `#00F3FF` (Cyan électrique)
- Secondaire : `#7000FF` (Violet néon)
- Accent succès : `#00FF88` (Vert néon)
- Accent danger : `#FF3366` (Rouge néon)
- Texte principal : `#E2E8F0`
- Texte secondaire : `#94A3B8`

**Typographie** :
- Titres : `Orbitron` (Google Fonts)
- Corps : `Rajdhani` (Google Fonts)

**Effets Visuels** :
- Glassmorphism sur les cartes
- Glow effects sur les éléments interactifs
- Animations de particules en arrière-plan
- Transitions fluides (0.3s ease)

## 3. Spécification Fonctionnelle

### A. Système d'Authentification

#### Connexion Client
- Champ unique : mot de passe (code d'accès)
- Liaison IP automatique à la première connexion
- Vérification IP à chaque connexion
- Message d'erreur si IP différente

#### Connexion Admin
- URL : `/admin-login`
- Identifiant : `Dxme`
- Mot de passe : `sikaxan3@gmail.com`
- Session sécurisée avec token

#### Protection Brute-Force
- Compteur de tentatives par IP
- Blocage temporaire après 3 échecs
- IP différente = tentative immédiate si code déjà utilisé

### B. Générateur de Codes

#### Paramètres
- Nombre de codes à générer
- Durée de validité (minimum 1h, puis 3h, 6h, 12h, 24h, 48h, Illimité)
- Génération automatique de codes alphanumériques

#### Stockage
- Code (haché)
- IP liée (lors de la première utilisation)
- Date de création
- Date d'expiration
- Statut (actif/révoqué)

### C. Système de Pronostics

#### Saisie (Admin)
- Équipe domicile
- Équipe extérieur
- Date et heure du match
- Compétition

#### Données Automatiques (via API)
- 5 derniers matchs de chaque équipe
- Historique des confrontations directes
- Formations probables
- Joueurs absents
- Statistiques clés (buts marqués/encassés, possession, shots)

#### Affichage Pronostic
- Probabilité de victoire/défait/nul
- Score prédit
- Niveau de confiance (1-5 étoiles)
- Paris recommandés (1X2, BTTS, Over/Under)
- Analyse textuelle

### D. Mode Maintenance

- Toggle dans le panel admin
- Redirection automatique des clients
- Accès préservés pour l'admin

## 4. Architecture Technique

### Stack
- **Backend** : Node.js + Express
- **Frontend** : HTML5 + CSS3 + Vanilla JS
- **Base de données** : SQLite (fichier local)
- **API Sports** : API-Football (simulation pour démonstration)

### Structure des Fichiers
```
/dxme-predict
  /public
    /css
      style.css
    /js
      main.js
      admin.js
      client.js
    /assets
  /src
    server.js
    database.js
    auth.js
    predictions.js
  package.json
  database.sqlite
```

## 5. Règles de Sécurité

- Hachage des mots de passe (bcrypt)
- Validation des entrées
- Headers de sécurité
- Rate limiting sur les connexions
- Sessions sécurisées

## 6. Critères d'Acceptation

1. ✓ Connexion admin fonctionnelle avec identifiants spécifiés
2. ✓ Génération de codes avec validité minimum 1h
3. ✓ Liaison IP fonctionnelle
4. ✓ Interface futuriste avec effets néon
5. ✓ Système de pronostics opérationnel
6. ✓ Mode maintenance basculable
7. ✓ Aucune marque de création visible
8. ✓ Design responsive
