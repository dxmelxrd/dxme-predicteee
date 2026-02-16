// Formations possibles
const formations = [
  '4-3-3', '4-2-3-1', '4-4-2', '3-5-2', '4-1-4-1', '3-4-3', '5-3-2', '4-4-1-1'
];

// Générer des statistiques simulées pour une équipe
function generateTeamStats(teamName) {
  const form = ['W', 'D', 'L'];
  const last5 = Array(5).fill(null).map(() => form[Math.floor(Math.random() * 3)]);
  
  const goalsFor = Math.floor(Math.random() * 30) + 10;
  const goalsAgainst = Math.floor(Math.random() * 25) + 5;
  
  return {
    last_5_matches: last5.join(' '),
    goals_scored: goalsFor,
    goals_conceded: goalsAgainst,
    goal_difference: goalsFor - goalsAgainst,
    form: last5.filter(r => r === 'W').length
  };
}

// Générer les données de match pour un pronostic
function generateMatchData(dbRef, predictionId, homeTeam, awayTeam) {
  // Données équipe à domicile
  const homeStats = generateTeamStats(homeTeam);
  const homeFormation = formations[Math.floor(Math.random() * formations.length)];
  const homeMissing = Math.random() > 0.5 ? ['Midfielder (injured)', 'Defender (suspended)'] : ['Goalkeeper (injured)'];

  dbRef.prepare(`
    INSERT INTO match_data (prediction_id, team, last_5_matches, probable_formation, missing_players, stats)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    predictionId,
    homeTeam,
    homeStats.last_5_matches,
    homeFormation,
    JSON.stringify(homeMissing),
    JSON.stringify(homeStats)
  );

  // Données équipe extérieure
  const awayStats = generateTeamStats(awayTeam);
  const awayFormation = formations[Math.floor(Math.random() * formations.length)];
  const awayMissing = Math.random() > 0.6 ? ['Forward (injured)'] : [];

  dbRef.prepare(`
    INSERT INTO match_data (prediction_id, team, last_5_matches, probable_formation, missing_players, stats)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    predictionId,
    awayTeam,
    awayStats.last_5_matches,
    awayFormation,
    JSON.stringify(awayMissing),
    JSON.stringify(awayStats)
  );

  // Historique des confrontations directes (simulé)
  const h2h = [];
  for (let i = 0; i < 5; i++) {
    const homeGoals = Math.floor(Math.random() * 4);
    const awayGoals = Math.floor(Math.random() * 3);
    h2h.push({
      home_team: homeTeam,
      away_team: awayTeam,
      home_score: homeGoals,
      away_score: awayGoals,
      competition: 'Head to Head'
    });
  }

  dbRef.prepare(`
    INSERT INTO match_data (prediction_id, team, head_to_head)
    VALUES (?, ?, ?)
  `).run(predictionId, 'H2H', JSON.stringify(h2h));
}

// Calculer les probabilités basées sur les statistiques
function calculateProbabilities(homeTeam, awayTeam, matchData) {
  const homeData = matchData.find(m => m.team === homeTeam);
  const awayData = matchData.find(m => m.team === awayTeam);

  if (!homeData || !awayData) {
    return { home: 33, draw: 33, away: 34 };
  }

  const homeStats = homeData.stats ? JSON.parse(homeData.stats) : {};
  const awayStats = awayData.stats ? JSON.parse(awayData.stats) : {};

  // Calcul basique basé sur la forme et les statistiques
  const homeStrength = (homeStats.form || 0) * 10 + (homeStats.goal_difference || 0);
  const awayStrength = (awayStats.form || 0) * 10 + (awayStats.goal_difference || 0);

  const totalStrength = homeStrength + awayStrength + 50; // +50 pour éviter les division par zéro

  let homeProb = Math.round(((homeStrength + 25) / totalStrength) * 100);
  let awayProb = Math.round(((awayStrength + 25) / totalStrength) * 100);
  let drawProb = 100 - homeProb - awayProb;

  // Ajuster pour que la somme soit 100
  if (drawProb < 10) {
    drawProb = 10;
    homeProb = Math.round((100 - drawProb) * (homeProb / (homeProb + awayProb)));
    awayProb = 100 - drawProb - homeProb;
  }

  return {
    home: homeProb,
    draw: drawProb,
    away: awayProb
  };
}

// Générer une analyse textuelle
function generateAnalysis(homeTeam, awayTeam, matchData, probabilities) {
  const homeData = matchData.find(m => m.team === homeTeam);
  const awayData = matchData.find(m => m.team === awayTeam);

  let analysis = '';

  // Analyse de la forme
  const homeForm = homeData?.stats ? JSON.parse(homeData.stats).form : 0;
  const awayForm = awayData?.stats ? JSON.parse(awayData.stats).form : 0;

  if (homeForm > awayForm) {
    analysis += `${homeTeam} est en meilleure forme avec ${homeForm} victoires sur les 5 derniers matchs. `;
  } else if (awayForm > homeForm) {
    analysis += `${awayTeam} semble en meilleure forme récente avec ${awayForm} victoires. `;
  } else {
    analysis += `Les deux équipes ont une forme similaire récemment. `;
  }

  // Avantage terrain
  if (probabilities.home > probabilities.away + 15) {
    analysis += `\nL'avantage terrain joue clairement en faveur de ${homeTeam}. `;
  }

  // Confrontations directes
  const h2h = matchData.find(m => m.team === 'H2H');
  if (h2h?.head_to_head) {
    const h2hData = JSON.parse(h2h.head_to_head);
    const homeWins = h2hData.filter(m => m.home_score > m.away_score).length;
    const awayWins = h2hData.filter(m => m.away_score > m.home_score).length;
    
    if (homeWins > awayWins) {
      analysis += `\n${homeTeam} domine dans les confrontations directes (${homeWins} victoires). `;
    } else if (awayWins > homeWins) {
      analysis += `${awayTeam} a l'avantage dans les face-à-face (${awayWins} victoires). `;
    }
  }

  return analysis;
}

module.exports = {
  generateMatchData,
  calculateProbabilities,
  generateAnalysis
};
