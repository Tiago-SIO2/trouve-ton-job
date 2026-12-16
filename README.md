# TrouveTonJob V3

TrouveTonJob aide les étudiants à repérer des stages et des alternances par filière, à préparer leurs lettres de motivation et à suivre leurs candidatures.

## Démarrage local

1. Installe Node.js 20 ou plus récent, puis lance `npm ci`.
2. Crée un projet Supabase de test et exécute `supabase-v3.sql` dans son éditeur SQL.
3. Copie `.env.example` dans `.env.local` et renseigne les valeurs du projet de test ainsi qu'un code d'accès et un secret aléatoires. La clé Gemini est facultative.
4. Lance `npm run dev` et ouvre [TrouveTonJob en local](http://127.0.0.1:3033).

Exécute `npm test` pour vérifier le filtrage des offres et l'extraction du nom d'école.

Les fichiers de données fournis démarrent vides. Les recherches en direct dépendent des sources disponibles et de leur configuration. L'envoi Gmail utilise le compte de l'utilisateur et requiert sa confirmation depuis l'application.

La licence de cette copie reste à valider avant publication.
