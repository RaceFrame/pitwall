# PITWALL — vérification locale des priorités P0 et P1

## Ce qui existait

L’application enregistrait déjà les sessions et proposait deux tours A/B, un record local, un rapport par virage, un coach de régularité, des courbes et un replay 2D. Le garage gérait déjà le calcul par durée ou par tours. Le centre de course utilisait seulement la durée avec un relevé de carburant. Le moteur de setups protégeait l’original par contrôle de révision et création d’un nouveau fichier. L’éditeur avait déjà trois modèles, une grille, l’annulation et des profils persistants.

## Parcours à vérifier

1. Sans session, suivre le guide du tableau de bord ou ouvrir la démo. Une erreur de lecture doit proposer une nouvelle tentative. Un chrono de démo ne doit pas devenir un record local.
2. Dans Analyse, filtrer par jeu, piste, voiture, version du jeu, type de session et météo. Choisir B puis A, le meilleur tour ou le tour précédent du même relais. Un record personnel compatible d’une autre session peut aussi servir de référence. L’écart est B moins A. Un écart positif représente du temps perdu par B.
3. Ouvrir les courbes depuis le conseil, déplacer le curseur et passer au replay. Les deux vues partagent la distance du tour A. Le mode temps du replay laisse B progresser à son propre rythme. Les repères de freinage indiquent le premier échantillon à au moins 16 % dans la fenêtre du virage. Les numéros suivent la détection sur A et peuvent différer des numéros officiels.
4. Dans le centre de course, tester un nombre de tours puis une durée. La durée est arrondie au tour supérieur. La réserve est ajoutée une fois. Le réservoir est facultatif pour le total. La capacité et, si elle est renseignée, l’énergie virtuelle bornent chaque relais. Le calcul du centre de course reste indépendant des valeurs du garage.
5. Dans Setups, vérifier la voiture, le circuit, le nom et la révision du fichier. Les indices sont des crans LMU. Le texte d’origine donne les unités quand le fichier les fournit. La prévisualisation est invalidée après chaque modification.
6. Dans Widgets HUD, ajouter et placer un widget, puis enregistrer la disposition dans Profils HUD. Vérifier le retour de la disposition au redémarrage.

## Limites des mesures

- Les anciennes sessions gardent une météo et une version inconnues. Deux historiques sans ces données restent comparables avec avertissement. Les groupes connus différents et les conditions variables sont écartés du rapprochement automatique entre sessions. Les températures sont affichées, sans correction du chrono.
- Les nouveaux tours LMU sont classés humides si le jeu signale de la pluie ou une humidité moyenne de la trajectoire d’au moins 1 %. Un changement entre sec et humide pendant le tour donne un tour variable. La version provient du champ natif du jeu. Les autres simulateurs peuvent laisser ces valeurs inconnues.
- Un relais est estimé par discontinuité de numérotation, pause de plus de 30 secondes entre tours ou hausse de carburant de plus de 0,5 L entre deux traces. Il ne prouve pas un arrêt aux stands.
- Le conseil A/B exige une perte de 0,050 à moins de 1,500 s, une différence mesurée et au moins trois échantillons de chaque tour dans le virage. Le coach de régularité nécessite au moins trois tours comparables. Trafic, charge et pneus restent des facteurs possibles. Sans coordonnées, la carte et le replay restent indisponibles.

## Contrôles effectués

- Tests TypeScript et React sur desktop, analyse, télémétrie, composants, cœur et web. Cas vides, démo, traces partielles, météo incompatible, navigation, estimation par tours et par temps, saisies invalides, copie de setup et persistance.
- Relecture locale en lecture seule de 19 sessions LMU et 148 tours. 146 traces exploitables, 23 relais estimés, 17 sessions avec deux tours exploitables et 18 avec une base carburant. Aucun fichier de session inclus dans le dépôt.
- Interface de production en français avec données simulées, réseau externe bloqué et profil Chrome isolé. Navigation en 800 × 600 et 1440 × 900. Le repère T3 à 28,64 % est conservé dans le replay. La disposition et les widgets actifs sont retrouvés au second lancement du navigateur.
- Tests Rust incluant la lecture des anciens fichiers, la sérialisation des nouveaux champs et la conservation des setups originaux. Lecture ponctuelle de LMU en direct, version 15000 et 13 voitures. Les canaux de température étaient à zéro à cet instant. Aucun relais complet en piste ni test de superposition sur le jeu n’a été effectué.
- Compilation Windows locale sans installateur. Le test de persistance utilise le navigateur et le rechargement du store. Le redémarrage complet de WebView2 reste à vérifier.

Pour rejouer le test facultatif sur des sessions locales depuis la racine du dépôt, utiliser PowerShell.

```powershell
$env:PITWALL_REVIEW_DIR = "$env:APPDATA\com.pitwall.desktop\sessions"
node_modules\.bin\vitest.cmd run --config apps/desktop/vite.config.mts savedSessions
Remove-Item Env:PITWALL_REVIEW_DIR
```

Le parcours local reste gratuit et utilisable hors ligne. La comparaison inter-pilotes P2 reste hors périmètre.
