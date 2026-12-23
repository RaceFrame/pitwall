# Coach LMU et références locales

Dans le tableau de bord, choisis une référence pour le delta du HUD et le coach. « IA juste devant » privilégie le même modèle, puis la même classe. Le gain visé recherche le tour enregistré le plus proche de l’objectif parmi les IA plus rapides. Vérifie le chrono et l’écart affichés puis clique sur « Choisir cette IA ». Le gain demandé ne modifie aucun enregistrement.

Dans « Pilotes », indique éventuellement un nom et importe un fichier JSON PITWALL. L’application retient le meilleur tour valide du fichier pour la voiture, le circuit, la météo, la version de LMU et le type de session. Chaque import est local, non vérifié et distinct du palmarès personnel. Un fichier identique réutilise le tour existant. Les imports restent dans le stockage local de la WebView, dans la limite de son quota. Le bouton d’export crée un fichier avec le meilleur tour de la session sur ton ordinateur.

## Suivi du virage travaillé

Active « Coach vocal LMU » dans Paramètres. Le premier conseil porte sur la plus grande perte mesurable entre 0,15 et 2 s. Une fois le conseil prononcé en entier, le tableau de bord affiche le virage, l’écart initial, le dernier écart et la cible. Un passage déjà effectué au moment du conseil ne compte pas.

Le coach suit le même tronçon sur les tours valides suivants, même si tu perds davantage ailleurs. Il signale les gains cumulés d’au moins un dixième depuis la dernière amélioration annoncée et la première réussite. Réduis la perte de moitié sur deux passages mesurables consécutifs pour valider l’exercice. Une trace manquante, un tour invalidé ou un écart supérieur à deux secondes en valeur absolue ne donnent aucun résultat.

Le coach privilégie ensuite les pertes répétées sur les trois derniers tours mesurés. Il laisse de côté le virage validé pendant les deux tours suivants. La mémoire locale conserve les 32 derniers contextes, sans les traces. Le circuit, la voiture du joueur, la version, le type de session, la météo et la référence exacte doivent correspondre pour reprendre un exercice. Un changement de référence repart donc avec son propre suivi.

## Fréquence et anticipation

| Réglage | Rappel avant virage | Délai minimal entre deux prises de parole | Même conseil en l’absence de progrès |
| --- | --- | --- | --- |
| Discret | Aucun | 45 s | Après 6 passages |
| Normal, par défaut | Au plus un tous les 2 tours | 25 s | Après 4 passages |
| Bavard | Au plus un par tour | 15 s | Après 3 passages |

Le rappel utilise la position, la vitesse de la voiture et le début du ralentissement de référence. La fenêtre visée est de 3,5 à 5,5 s avant ce point. Pour deux virages séparés par moins de 90 m entre la sortie du premier et l’entrée du second, le coach peut nommer le second avant l’enchaînement. Il garde le silence si le virage visé est ambigu. Les bilans peuvent attendre une ligne droite pendant 35 s au maximum. Le coach raccourcit le bilan quand il reste moins de 10 s avant le prochain ralentissement.

Le bilan attend au moins 0,7 s de conduite stable et une marge estimée de 6 s avant le prochain ralentissement. Si la voix est coupée avant le premier mot, le coach peut réessayer pendant la fenêtre initiale. Un conseil commencé avant la ligne et terminé après reste associé au virage annoncé. Le passage effectué avant ce conseil ne compte pas dans les progrès.

Un freinage, un braquage important, les aides en intervention, la proximité d’une voiture au radar, les stands ou un drapeau jaune peuvent empêcher ou interrompre la parole. Un bref signal du limiteur coupe la radio sans invalider à lui seul un tour chronométré par LMU. La fenêtre principale gère seule la voix. Le masque F8 agit sur l’overlay.

## Bibliothèque et IA adaptative

Le choix « IA adaptative » recherche le tour compatible immédiatement plus rapide que ton meilleur tour enregistré, dans la limite de 1 %. La fenêtre principale vérifie le record au changement de tour. Tant que la cible convient et reste devant toi, les nouvelles captures ne déplacent pas l’objectif. Si tu la bats, la prochaine cible réelle prend le relais. Sans chrono suffisamment proche, le mode reste en attente. Tu peux toujours sélectionner un tour fixe ou revenir au meilleur tour personnel.

La bibliothèque distingue les niveaux « IA juste devant », « IA intermédiaire » et « IA la plus rapide » quand les chronos le permettent. Le niveau intermédiaire correspond à un tour enregistré au milieu du groupe plus rapide. Le raccourci « Pilote juste devant » propose séparément l’import humain compatible immédiatement plus rapide. Un import reste non vérifié et ne remplace jamais automatiquement une IA.

La capture hors ligne vérifie le chrono officiel, les distances, la continuité et la cohérence entre vitesse et trajectoire. À partir de cinq tours comparables, le classement écarte les chronos à plus de 12 % de la médiane sans supprimer les fichiers. Les températures restent indicatives. La physique des IA peut différer de celle du joueur. Le coach utilise leurs chronos et leurs vitesses. Leurs commandes de pédales ne pilotent ni le rappel de freinage ni le fantôme des pédales.

## Essais en ligne et passage en course

En multijoueur LMU, le coach et l’enregistreur attendent le temps confirmé au passage de la ligne. Un signal de chronométrage provisoire peut couper la voix sans condamner tout le tour. Un tour incomplet, un passage aux stands ou un chrono ancien sans nouvelle confirmation ne donnent pas de record.

Après la séance, « Actualiser » dans Analyse relit aussi les résultats multijoueurs locaux disponibles dans `UserData/Log/Results`. Pour retrouver un tour rejeté dans un ancien enregistrement, PITWALL vérifie le circuit, la version, le type et le début de session, la voiture, les numéros de tour, les chronos et les vitesses de pointe. Il faut au moins deux concordances pour un seul pilote et un seul fichier. Les fichiers d’origine restent intacts. Si le résultat XML est déplacé ou supprimé, cette confirmation complémentaire n’est plus disponible.

La carte du HUD peut reprendre les coordonnées d’un tour complet sur la même variante du circuit et la même version du jeu, même en changeant de voiture ou en passant des essais à la course. Sur une piste inédite, les positions réelles des voitures en piste aident à compléter le tracé. Sans couverture suffisante, la carte se dessine progressivement.

Le bandeau des stands recherche un relais compatible avec une consommation mesurable. À défaut, la mesure directe de carburant du dernier tour complet sans ravitaillement peut donner une autonomie. Une estimation de départ en course exige aussi une stratégie calculable pour la durée ou le nombre de tours annoncé par LMU.

## Essai sur piste

1. Dans Paramètres, coche « Activer en piste » et vérifie la voix locale avec « Tester la voix ».
2. En essais hors ligne, sélectionne un tour IA compatible et ouvre l’overlay. F8 le masque ou le réaffiche.
3. Après un tour complet valide, laisse finir le premier conseil. Vérifie le virage affiché et la perte initiale. Reviens au garage puis reprends la même référence. Vérifie les rappels sur les portions dégagées, le silence au freinage et le passage au prochain exercice après deux réussites.
4. Dans Profil pilote, consulte « Pertes récurrentes ». Chaque virage exige trois passages mesurables, dont au moins deux et au moins la moitié avec une perte significative. La médiane porte sur les pertes retenues. Le classement multiplie cette médiane par le nombre de pertes. Le premier objectif consiste à réduire cette médiane de moitié.
5. Pour élargir l’échantillon, ajoute jusqu’à deux sessions précédentes compatibles. Les écarts de vitesse se calculent face à la référence. La dispersion du freinage, le temps jusqu’à 50 % de gaz et la régularité des passages décrivent tes propres tours.

## Repères

Les intervalles de distance normalisée dans `libs/analysis/src/lib/landmarks.ts` proviennent de traces locales. On repère le minimum de vitesse et on vérifie le tracé et sa longueur. L’ordre des ralentissements dépend de la voiture et ne donne pas les numéros officiels. Les noms et les conventions de numérotation suivent les guides d’[Interlagos](https://www.mercedesamgf1.com/news/how-the-interlagos-corners-got-their-names), [Monza](https://www.monzanet.it/en/circuit/) et [Fuji](https://www.gt-world-challenge-asia.com/documents/notice/1025/Fuji%2BSpeedway%2BTrack%2BMap.pdf). Les appellations et les sponsors peuvent varier selon les séries. Hors de ces repères, la voix décrit la position du freinage dans le tour et ajoute le sens du virage si la trajectoire le permet.

Aucune télémétrie personnelle ni référence IA ne doit être ajoutée au dépôt pour rejouer les tests. Les tests de données locales utilisent des chemins fournis par variables d’environnement et ne modifient pas les fichiers d’origine.
