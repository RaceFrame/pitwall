import type { TranslationKey } from './en';

/**
 * Natural French simracing translation dictionary for PITWALL.
 * Keeps standard motorsport acronyms (TC, ABS, BB, VE, RPM, PB, DRS, LMU, F8)
 * while translating UI chrome, coaching, analysis, and HUD labels cleanly.
 */
export const FR: Record<TranslationKey, string> = {
  // ===== Language & Common =====
  'lang.label': 'Langue',
  'lang.sectionTitle': 'Langue',
  'lang.sectionSub':
    'Choisissez la langue d’affichage de PITWALL et de l’overlay en jeu.',
  'lang.switcherAria': 'Langue d’affichage',
  'lang.switchTo': 'Passer la langue en {lang}',
  'lang.en': 'English',
  'lang.fr': 'Français',

  'common.refresh': 'Actualiser',
  'common.dismiss': 'Fermer',
  'common.retry': 'Réessayer',
  'common.apply': 'Appliquer',
  'common.remove': 'Retirer',
  'common.edit': 'Modifier',
  'common.selected': 'Sélectionné',
  'common.optional': 'Optionnel',
  'common.unavailable': 'Indisponible',
  'common.hidden': 'Masqué',
  'common.offline': 'Hors ligne',
  'common.justNow': 'À l’instant',
  'common.minAgo': 'Il y a {n} min',
  'common.hoursAgo': 'Il y a {n} h',
  'common.yesterday': 'Hier',
  'common.daysAgo': 'Il y a {n} j',
  'common.weekAgo': 'Il y a 1 sem.',
  'common.weeksAgo': 'Il y a {n} sem.',
  'common.monthAgo': 'Il y a 1 mois',
  'common.monthsAgo': 'Il y a {n} mois',
  'common.lap': 'tour',
  'common.laps': 'tours',

  // ===== Simulators & Session Types =====
  'sim.source.mock': 'Simulation (données démo)',
  'sim.source.mockShort': 'Simu démo',
  'sim.status.offline': 'hors ligne',
  'sim.status.menu': 'dans le menu',
  'sim.status.garage': 'au garage',
  'sim.status.driving': 'en piste',
  'sim.hint.lmu':
    'Lancez LMU en mode Sans bordure / Fenêtré et activez Paramètres → Gameplay → Activer les plugins (aucune DLL supplémentaire requise).',
  'sim.hint.iracing':
    'Lancez iRacing en mode Sans bordure / Fenêtré · appuyez sur F8 à tout moment pour afficher ou masquer l’overlay.',
  'sim.hint.acc':
    'Lancez ACC en mode Sans bordure / Fenêtré · appuyez sur F8 à tout moment pour afficher ou masquer l’overlay.',

  'session.type.practice': 'Essais',
  'session.type.qualifying': 'Qualifications',
  'session.type.race': 'Course',
  'session.type.unknown': 'Session',
  'session.typeUpper.practice': 'ESSAIS',
  'session.typeUpper.qualifying': 'QUALIFS',
  'session.typeUpper.race': 'COURSE',
  'session.typeUpper.unknown': 'SESSION',
  'session.typeLower.practice': 'essais',
  'session.typeLower.qualifying': 'qualifs',
  'session.typeLower.race': 'course',
  'session.typeLower.unknown': 'session',

  // ===== Desktop Shell & Navigation =====
  'nav.section.workspace': 'Espace de travail',
  'nav.section.overlay': 'Overlay',
  'nav.section.activeSim': 'Simulateur actif',
  'nav.dashboard': 'Tableau de bord',
  'nav.race': 'Centre de course',
  'nav.setups': 'Setups voiture',
  'nav.driver': 'Profil pilote',
  'nav.analysis': 'Analyse',
  'nav.library': 'Widgets HUD',
  'nav.editor': 'Éditeur HUD',
  'nav.profiles': 'Profils',
  'nav.settings': 'Paramètres',
  'nav.goLive': 'Lancer l’overlay',

  'page.dashboard.title': 'Tableau de bord',
  'page.dashboard.subDemo': 'Le Mans Ultimate · Aperçu démo',
  'page.dashboard.subDriving': 'En piste · {sim}',
  'page.dashboard.subGarage': 'Au garage · {sim}',
  'page.dashboard.subMenu': '{sim} ouvert · dans le menu',
  'page.dashboard.subOffline': '{sim} · hors ligne',
  'page.race.title': 'Centre de course',
  'page.race.sub':
    'Le Mans Ultimate · Objectifs d’essais et stratégie de course',
  'page.setups.title': 'Setups voiture',
  'page.setups.sub': 'Le Mans Ultimate · Garage local',
  'page.driver.title': 'Profil pilote',
  'page.driver.sub':
    'Records personnels, aptitudes de pilotage et objectifs de la prochaine session',
  'page.analysis.title': 'Analyse de session',
  'page.analysis.sub':
    'Débriefing de relais, deltas virage par virage, courbes télémétriques et Replay 2D',
  'page.library.title': 'Bibliothèque de widgets',
  'page.library.sub': 'Ajoutez des widgets télémétriques à votre overlay',
  'page.editor.title': 'Éditeur de disposition',
  'page.editor.sub': 'Placez chaque widget exactement où vous le souhaitez',
  'page.profiles.title': 'Profils',
  'page.profiles.sub': 'Configurations d’overlay par voiture et par circuit',
  'page.settings.title': 'Paramètres',
  'page.settings.sub': 'Connexions, raccourcis clavier et préférences',

  'titlebar.onTrack': 'En piste',
  'titlebar.inGarage': 'Au garage',
  'titlebar.inMenu': 'dans le menu',
  'titlebar.simOffline': 'Simulateur hors ligne',
  'titlebar.telemetry': 'télémétrie',
  'topbar.updating': 'Mise à jour…',
  'topbar.updateVersion': 'Mettre à jour v{version}',
  'topbar.installUpdateTitle': 'Installer PITWALL v{version}',
  'topbar.notifications': 'Notifications',

  'overlayBar.live': 'ACTIF',
  'overlayBar.hotkey': 'F8 afficher / masquer',
  'overlayBar.exit': 'Fermer l’overlay',

  // ===== Desktop Dashboard =====
  'dashboard.telemetryUnavailable':
    'Télémétrie enregistrée indisponible. Affichage d’un relais de démonstration.',
  'dashboard.demoConnectHint':
    'Aperçu démo · Connectez LMU dans l’application bureau pour enregistrer vos tours.',
  'dashboard.editLayout': 'Éditer le HUD',
  'dashboard.armOverlay': 'Armer l’overlay',
  'dashboard.statusDriving': 'EN PISTE · EN DIRECT',
  'dashboard.statusGarage': 'AU GARAGE',
  'dashboard.statusMenu': '{short} OUVERT · MENU',
  'dashboard.statusOffline': 'SIMULATEUR HORS LIGNE',
  'dashboard.heroInMenu': 'Dans le menu du jeu',
  'dashboard.heroNoSession': 'Aucune session active',
  'dashboard.heroTrackMenu':
    'Choisissez une voiture et un circuit pour charger le briefing garage',
  'dashboard.heroTrackOffline':
    'Jeu fermé — lancez le simulateur pour vous connecter',
  'dashboard.bestLap': 'Meilleur tour',
  'dashboard.lastLap': 'Dernier tour',
  'dashboard.position': 'Position',
  'dashboard.lap': 'Tour',
  'dashboard.ofLaps': 'sur {total}',
  'dashboard.kpi.fuel': 'Carburant',
  'dashboard.kpi.lapsRemaining': '{laps} tours restants',
  'dashboard.kpi.calibrating': 'Calibration…',
  'dashboard.kpi.frontTemp': 'Temp. avant',
  'dashboard.kpi.frontAxleAvg': 'Moyenne train avant',
  'dashboard.kpi.delta': 'Delta',
  'dashboard.kpi.vsBestLap': 'vs meilleur tour',
  'dashboard.kpi.trackAir': 'Piste / Air',
  'dashboard.kpi.trackAmbient': 'Piste / ambiant',
  'dashboard.activeOverlay': 'Overlay actif',
  'dashboard.noActiveSession': 'Aucune session active',
  'dashboard.previewLive': 'Aperçu en direct',
  'dashboard.widgetsOnScreen': 'Widgets à l’écran',
  'dashboard.activeCount': '{count} actif(s)',
  'dashboard.debriefEyebrow': 'DÉBRIEFING DE RELAIS',
  'dashboard.debriefBestMeta': 'Meilleur {best} · {laps} tours · {when}',
  'dashboard.debriefEmpty':
    'Consultez votre note de relais, meilleur théorique, top 3 des pertes par virage et Replay 2D après chaque sortie.',
  'dashboard.planRace': 'Préparer une course',
  'dashboard.openStintReport': 'Ouvrir le rapport',
  'dashboard.exploreDemoReport': 'Voir le rapport démo',

  // ===== Widget Library =====
  'library.searchPlaceholder': 'Rechercher parmi {count} widgets…',
  'library.simPreview': 'Aperçu simulé',
  'library.simPreviewTitle':
    'Simulateur hors ligne — affichage de données simulées pour prévisualiser chaque widget.',
  'library.cat.All': 'Tous',
  'library.cat.Driving': 'Pilotage',
  'library.cat.Car': 'Voiture',
  'library.cat.Track': 'Piste',
  'library.cat.Timing': 'Chrono',
  'library.cat.Strategy': 'Stratégie',
  'library.popular': 'Populaire',
  'library.onOverlay': 'Sur l’overlay',
  'library.addToLayout': 'Ajouter au HUD',

  // ===== Layout Editor & Profiles =====
  'editor.done': 'Terminer',
  'editor.undo': 'Annuler (Ctrl+Z)',
  'editor.redo': 'Rétablir (Ctrl+Y)',
  'editor.photo': 'Capture',
  'editor.clearPhoto': 'Retirer l’image',
  'editor.panel': 'Widgets',
  'editor.empty': 'Choisissez un préréglage ou ajoutez un widget',
  'editor.auto': 'Sauvegarde auto',
  'editor.help': 'Glisser pour déplacer · ↘ Redimensionner · Flèches 1 px · Maj 10 px · Alt sans grille',
  'editor.start': 'Appliquer LMU Sprint',
  'editor.anchor': 'Placement rapide',
  'editor.reset': 'Réinitialiser',
  'editor.add': 'Ajouter',
  'editor.resize': 'Glisser pour redimensionner',
  'ref.title': 'Référence du HUD en piste',
  'ref.hint': 'Le Ghost et le coach de freinage utilisent votre meilleur tour valide. Choisissez un tour pour y comparer aussi le Delta.',
  'ref.auto': 'Auto · record personnel',
  'ref.other': 'Tour choisi dans une autre session',
  'ref.lap': 'Tour {n}',
  'ref.empty': 'Enregistrez un tour complet et valide pour le choisir ici.',
  'voice.title': 'Coach vocal LMU',
  'voice.hint': 'Un conseil après un tour valide si vous perdez au moins 0,15 s dans un virage. Choisissez votre référence dans Analyse. Voix locale.',
  'voice.enable': 'Activer en piste',
  'voice.test': 'Tester la voix',
  'voice.unavailable': 'Aucune voix locale disponible pour cette langue.',
  'voice.late': 'Virage {n}, tu perds {seconds} seconde. Essaie de freiner un peu plus tôt.',
  'voice.loss': 'Ta plus grosse perte est au virage {n}, {seconds} seconde.',
  'editor.snap': 'Grille',
  'editor.presets': 'PRÉRÉGLAGES',
  'editor.widgetsOnCanvas': 'WIDGETS SUR LE HUD',
  'editor.selected': 'SÉLECTION',
  'editor.selectHint':
    'Sélectionnez un widget sur le canevas pour ajuster sa position.',
  'editor.horizontal': 'Horizontal',
  'editor.vertical': 'Vertical',
  'editor.scale': 'Échelle',
  'editor.bgOpacity': 'Opacité du fond',
  'editor.framelessTitle': 'Mode Pro HUD sans bordure',
  'editor.framelessSub': 'Masquer l’en-tête du widget en piste',

  'preset.lmu_sprint.name': 'LMU Sprint',
  'preset.lmu_sprint.tagline':
    'HUD épuré pour les Daily Races de 20–40 min : pédales, delta, radar, relatif, pneus et limites de piste.',
  'preset.lmu_endurance.name': 'LMU Endurance',
  'preset.lmu_endurance.tagline':
    'HUD complet WEC avec VE, calculateur carburant, météo, classement et limites de piste.',
  'preset.quali_hotlap.name': 'Qualifs / Hotlap',
  'preset.quali_hotlap.tagline':
    'Configuration chrono sans distraction : Coach Frein, pédales fantôme, delta, pneus et électronique.',

  'profiles.saveCurrent': 'Enregistrer la disposition',
  'profiles.savedHeading': 'PROFILS ENREGISTRÉS',
  'profiles.emptyStart':
    'Aucun profil personnalisé pour le moment. Choisissez un préréglage ci-dessous ou agencez votre HUD, puis cliquez sur',
  'profiles.deleteProfile': 'Supprimer le profil',
  'profiles.widgetsCount': '{count} widgets',
  'profiles.starterPresets': 'PRÉRÉGLAGES DE DÉPART',
  'profiles.builtIn': '{count} widgets · intégré',
  'profiles.savedMeta': 'enregistré {when}',
  'profiles.openInEditor': 'Ouvrir dans l’éditeur',
  'profiles.applyToOverlay': 'Appliquer à l’overlay',
  'profiles.statWidgets': 'Widgets',
  'profiles.statOnLayout': 'Sur cette disposition',
  'profiles.statResolution': 'Résolution',
  'profiles.statThisDisplay': 'Cet écran',
  'profiles.statSaved': 'Enregistré',
  'profiles.starterPresetBadge': 'Préréglage intégré',
  'profiles.loadInEditor': 'Charger dans l’éditeur',
  'profiles.applyPresetNow': 'Appliquer ce préréglage',
  'profiles.statPreArranged': 'Pro HUD pré-configuré',
  'profiles.statAutoScaled': 'Mise à l’échelle auto',
  'profiles.statMode': 'Mode',
  'profiles.statFrameless': 'Sans bordure',
  'profiles.statEditablePerWidget': 'Réglable par widget',
  'profiles.noneSelected': 'Aucun profil sélectionné.',
  'profiles.noneSelectedSub':
    'Enregistrez votre disposition actuelle pour commencer.',
  'profiles.defaultName': 'HUD {sim}',

  'liveOverlay.dropScreenshot':
    'Déposez votre capture d’écran LMU / iRacing / ACC ici',
  'liveOverlay.armed': 'ARMÉ',
  'liveOverlay.hotkey': 'F8 afficher/masquer',
  'liveOverlay.dropHint':
    'Déposez une capture en jeu pour tester votre vrai HUD →',
  'imageSlot.placeholder': 'Déposez une image',
  'imageSlot.orBrowse': 'ou',
  'imageSlot.browseFiles': 'parcourir les fichiers',
  'imageSlot.invalidType': 'Déposez une image PNG, JPEG, WebP ou AVIF.',
  'imageSlot.readError': 'Impossible de lire cette image.',

  // ===== Settings =====
  'settings.connectionTitle': 'Connexion',
  'settings.connectionSub':
    'PITWALL lit la télémétrie en direct depuis votre simulateur.',
  'settings.apiDetected': 'API détectée · lecture de la mémoire partagée',
  'settings.notRunning': 'Non lancé',
  'settings.linked': 'Connecté',
  'settings.displayTitle': 'Écran de l’overlay',
  'settings.displaySub':
    'Choisissez l’écran qui affiche le HUD transparent (idéal pour les configurations multi-écrans et triple screen).',
  'settings.displayDesktopOnly':
    'La sélection d’écran est disponible dans l’application Windows.',
  'settings.displayAuto': 'Auto (même écran que PITWALL)',
  'settings.displayAutoSub':
    'Ouvre l’overlay sur le moniteur où se trouve la fenêtre PITWALL.',
  'settings.primary': 'Principal',
  'settings.positionCoords': 'Position ({x}, {y})',
  'settings.prefsTitle': 'Préférences',
  'settings.pref.launch.title': 'Lancer avec Windows',
  'settings.pref.launch.desc':
    'Démarrer PITWALL réduit au lancement du système.',
  'settings.pref.hotkeys.title': 'Raccourcis globaux',
  'settings.pref.hotkeys.desc':
    'Afficher/masquer l’overlay avec F8, changer de disposition avec F9.',
  'settings.pref.autohide.title': 'Masquer dans les replays',
  'settings.pref.autohide.desc':
    'Masquer les widgets pendant les replays et la caméra spectateur.',
  'settings.pref.hardware.title': 'Intégration Stream Deck',
  'settings.pref.hardware.desc':
    'Assigner les actions de disposition aux touches du Stream Deck.',
  'settings.pref.savetel.title': 'Enregistrer la télémétrie',
  'settings.pref.savetel.desc':
    'Sauvegarder automatiquement les tours complets en local pour l’analyse post-session.',

  // ===== Community Settings =====
  'community.title': 'Données communautaires LMU {state}',
  'community.on': 'ACTIVÉ',
  'community.off': 'DÉSACTIVÉ',
  'community.desc':
    'Participez aux références de rythme et à l’analyse de pilotage. Une fois activé, seuls les tours commencés après votre accord sont éligibles, y compris dans la session LMU en cours. Hors piste, PITWALL envoie automatiquement le meilleur tour éligible de chaque session vers Supabase (commandes, position, pneus, carburant, énergie, voiture, circuit, type de session, températures et identifiant d’installation aléatoire). Aucun lien public ni compte. Désactivez pour stopper les futurs envois et supprimez vos tours ici avant de réinitialiser l’app.',
  'community.stop': 'Arrêter le partage',
  'community.enable': 'Activer le partage automatique',
  'community.delete': 'Supprimer mes contributions',
  'community.confirmDelete':
    'Arrêter le partage et supprimer définitivement les tours envoyés depuis cette installation ?',
  'community.deleted': 'Contributions supprimées. Sessions locales conservées.',
  'community.deleteFailed':
    'Échec de la suppression. Envois arrêtés. Veuillez réessayer.',
  'community.partialSyncFailed':
    'Certains tours n’ont pas pu être synchronisés. Nouvelle tentative plus tard.',
  'community.syncUnavailable':
    'Synchronisation indisponible. Nouvelle tentative plus tard.',

  // ===== Overlay Window =====
  'overlay.pitGarage': 'GARAGE STANDS',
  'overlay.f8Hide': 'F8 MASQUER',
  'overlay.raceLaps': '{laps} tours',
  'overlay.raceHours': 'Course {hours}h',
  'overlay.raceMins': 'Course {mins} min',
  'overlay.lapsShort': '~{laps} tours',
  'overlay.perLapUnit': '{fuel} L/tour',
  'overlay.veLimit': 'Limite VE : {laps} tours/relais',
  'overlay.estCar': 'est. ({car})',
  'overlay.driveToCalibrate': 'faites 1 tour pour calibrer',
  'overlay.loadFuel': 'CARBURANT DÉPART',
  'overlay.inTank': 'RÉSERVOIR',
  'overlay.inTankAmount': 'RÉSERVOIR {fuel} L',
  'overlay.approxLapsUpper': '~{laps} TOURS',
  'overlay.armedTitle': 'PITWALL ARMÉ',
  'overlay.standbyTitle': 'PITWALL EN VEILLE',
  'overlay.inMenuUpper': 'DANS LE MENU',
  'overlay.offlineUpper': 'HORS LIGNE',
  'overlay.menuHint':
    'Choisissez une voiture et un circuit — le briefing carburant s’ouvre au garage',
  'overlay.waitingForSim': 'En attente du lancement de {sim}…',

  // ===== Pre-Race Calculator =====
  'prerace.title': 'Calculateur carburant & stratégie de relais',
  'prerace.defaultSub':
    'Affiché automatiquement sur l’overlay armé lorsque vous êtes au garage / réglages voiture',
  'prerace.noStintYet':
    'Aucun relais enregistré pour {car} · {track} (estimation manuelle)',
  'prerace.noFuelData':
    'Pas encore de consommation fiable — estimation manuelle utilisée',
  'prerace.estFromCar':
    'Estimé depuis {sourceCar} sur ce circuit — faites 1 tour en {car} pour calibrer',
  'prerace.autoFilled': 'Rempli automatiquement depuis le relais : {label}',
  'prerace.switchToLaps': 'Passer en tours',
  'prerace.switchToTimed': 'Passer en temps',
  'prerace.raceMin': 'COURSE (MIN)',
  'prerace.raceLaps': 'COURSE (TOURS)',
  'prerace.lapTimeSec': 'TEMPS TOUR (SEC)',
  'prerace.fuelPerLap': 'CARBU / TOUR (L)',
  'prerace.vePerLap': 'VE LMU / TOUR (%)',
  'prerace.tankMax': 'RÉSERVOIR MAX (L)',
  'prerace.marginLaps': 'MARGE (TOURS)',
  'prerace.loadAtStart': 'À EMBARQUER AU DÉPART',
  'prerace.estLapsSummary':
    'Est. {laps} tours (+{margin} marge) · Total {total} L',
  'prerace.estLapsPrefix': 'Est.',
  'prerace.estLapsMid': 'tours (+{margin} marge) · Total',
  'prerace.pitStops': 'Arrêts aux stands :',
  'prerace.lapsPerStint': '· ~{laps} tours/relais',
  'prerace.veCapNotice':
    'L’Énergie Virtuelle (VE) LMU limite le relais à {laps} tours — carburant plafonné pour éviter le poids mort.',

  // ===== Driver Home, Profile, Metrics & Coach =====
  'driverHome.demoSession': 'Session démo',
  'driverHome.latestStint': 'Dernier relais',
  'driverHome.sampleTelemetry': 'Télémétrie d’exemple',
  'driverHome.exploreDemoReport': 'Voir le rapport démo',
  'driverHome.reviewStint': 'Analyser le relais',
  'driverHome.planRace': 'Préparer une course',
  'driverHome.recordedLineAria': 'Trajectoire enregistrée',
  'driverHome.demoBest': 'Meilleur (démo)',
  'driverHome.personalBest': 'Record personnel (PB)',
  'driverHome.stintBest': 'Meilleur du relais',
  'driverHome.validLaps': 'Tours valides',
  'driverHome.sessions': 'Sessions',
  'driverHome.paceTrend': 'Évolution du rythme',
  'driverHome.tabLaps': 'Tours',
  'driverHome.tabSessions': 'Sessions',
  'driverHome.needTwoLaps':
    'Complétez deux tours valides pour comparer votre rythme.',
  'driverHome.needTwoSessions':
    'Enregistrez deux sessions avec des tours valides sur ce combo voiture/circuit pour suivre votre progression.',
  'driverHome.validLapsCaption': 'Tours valides · meilleurs chronos en haut',
  'driverHome.sessionBestsCaption':
    'Meilleurs par session · chronos les plus rapides en haut',
  'driverHome.bestPrefix': 'Meilleur · ',
  'driverHome.drivingSkills': 'Aptitudes de pilotage',
  'driverHome.driverProfileBtn': 'Profil pilote',

  'driverProfile.demoSource': 'Démo · télémétrie d’exemple',
  'driverProfile.localSource': 'Enregistrements locaux',
  'driverProfile.analyzeSession': 'Analyser la session →',
  'driverProfile.selectComboAria': 'Simulateur, circuit et voiture',
  'driverProfile.selectSessionAria': 'Session enregistrée',
  'driverProfile.selectedSessionScore': 'Session sélectionnée · /100',
  'driverProfile.howScoresWork': 'Comment sont calculées les notes',
  'driverProfile.scoresExplain1':
    'Ce sont des objectifs personnels d’entraînement. Le rythme perd 10 points par pourcent de retard sur votre PB local. Le freinage mesure la dispersion des points de freinage et la régularité celle des temps au tour. Tours propres indique la part de tours complets valides.',
  'driverProfile.scoresExplain2':
    'La gestion mesure la variation de consommation d’énergie (ou carburant) et de température moyenne des pneus en fin de tour. Chaque point de pourcentage d’écart-type relatif coûte 5 points. Les conditions et la mise en température influencent ce score ; les capteurs absents sont ignorés.',
  'driverProfile.sessionBest': 'Meilleur de session',
  'driverProfile.strength': 'Point fort · {label}',
  'driverProfile.nextSession': 'Prochaine session',
  'driverProfile.focusOn': 'Travailler : {axis}',
  'driverProfile.buildLongerStint': 'Allonger le relais',
  'driverProfile.recordThreeLaps':
    'Enregistrez trois tours complets et valides pour établir votre base.',
  'driverProfile.holdPaceFive':
    'Maintenez ce rythme sur cinq tours valides consécutifs.',
  'driverProfile.lapTimeHistory': 'Historique des chronos',
  'driverProfile.sessionsRatio': '{times} / {total} sessions',
  'driverProfile.bestValidCaption':
    'Meilleur tour valide par session · plus rapide en haut',
  'driverProfile.bestValidAria':
    'Meilleur tour valide par session, plus rapide en haut',

  'metrics.axis.pace': 'Rythme',
  'metrics.axis.braking': 'Freinage',
  'metrics.axis.consistency': 'Régularité',
  'metrics.axis.management': 'Gestion',
  'metrics.axis.cleanLaps': 'Tours propres',
  'metrics.pace.setValid': 'Réalisez un tour valide',
  'metrics.pace.gap': '+{gap}% vs PB',
  'metrics.pace.goal':
    'Visez trois tours propres à moins de 1 % de votre record personnel.',
  'metrics.braking.repeat': 'Répétez une zone de freinage',
  'metrics.braking.goal':
    'Utilisez un repère fixe de freinage sur trois tours. Visez moins de 5 m d’écart.',
  'metrics.consistency.recordTwo': 'Enregistrez deux tours valides',
  'metrics.consistency.goal':
    'Faites un relais de cinq tours en gardant un écart inférieur à 0,5 s.',
  'metrics.management.fuel': 'Carbu',
  'metrics.management.tyreTemp': 'Temp. pneus ±{pct}%',
  'metrics.management.needSensors': 'Capteurs répétés nécessaires',
  'metrics.management.goal':
    'Répétez les mêmes points de lever de pied sur trois tours et comparez conso et températures de pneus.',
  'metrics.clean.detail': '{valid} / {complete} tours complets valides',
  'metrics.clean.goal':
    'Enchaînez trois tours valides avant de chercher les limites.',

  'coach.aria': 'Coach PITWALL',
  'coach.label': 'COACH PITWALL',
  'coach.demoSuffix': ' · DÉMO',
  'coach.stintScore': 'Relais {score}/100',
  'coach.pts': '{delta} pts',
  'coach.goalReached': 'Objectif atteint',
  'coach.previousGoal': 'Objectif précédent',
  'coach.noComparableLaps': 'Aucun tour comparable',
  'coach.bestRun':
    'Meilleure série {bestRun} / {reps} tours consécutifs · {hits} sur {measured} tours mesurés dans la cible',
  'coach.bestLapDelta': 'Meilleur tour {delta} s',
  'coach.prevUnavailable': 'Enregistrement précédent indisponible.',
  'coach.nextSessionReps':
    'Prochaine session · {reps} tours valides consécutifs',
  'coach.replayCorner': 'Revoir T{corner}',
  'coach.cornerObjective': 'T{corner} en {sec} s ou moins',
  'coach.completeThreeClean': 'Enchaîner trois tours propres',
  'coach.lapTimeUnder': 'Chrono ≤ {time}',
  'coach.drillSummary':
    'Au moins 0.050 s perdus sur {count} tours par rapport au meilleur de la session (T{refLap}). Exemple T{exampleLap} · +{loss} s · {summary}',
  'coach.instr.baseline':
    'Établissez d’abord une référence avant de travailler virage par virage.',
  'coach.instr.stayWithin1':
    'Restez à moins de 1 % de votre meilleur tour de cette session.',
  'coach.instr.braking':
    'Comparez l’attaque des freins dans le replay et gardez le même repère visuel à chaque tour.',
  'coach.instr.apex':
    'Comparez la trajectoire à l’inscription et la vitesse minimale au point de corde.',
  'coach.instr.throttle':
    'Vérifiez quand vous débraquez le volant et remettez plein gaz.',
  'coach.instr.exit':
    'Comparez votre trajectoire de sortie et votre vitesse en redressant le volant.',
  'coach.instr.default':
    'Comparez vos trajectoires d’entrée et de sortie dans le replay pour réduire l’écart de moitié.',

  'benchmark.title': 'Communauté LMU · Bêta',
  'benchmark.checking': 'Vérification…',
  'benchmark.compare': 'Comparer le rythme',
  'benchmark.privacy':
    'Seuls les noms du circuit et de la voiture sont envoyés. Votre tour reste sur cet appareil.',
  'benchmark.empty':
    'En attente de 20 installations distinctes sur ce combo.',
  'benchmark.error': 'Chronos communautaires indisponibles. Réessayez plus tard.',
  'benchmark.contributors':
    '{count} installations · un meilleur tour chacune · conditions mixtes',
  'benchmark.top10': 'Top 10 %',
  'benchmark.top25': 'Top 25 %',
  'benchmark.median': 'Médiane',
  'benchmark.p75': '75e centile',
  'benchmark.footnote':
    'Les écarts comparent votre PB aux chronos communautaires arrondis. Un chiffre négatif signifie plus rapide.',

  // ===== Race Center & Daily Races =====
  'race.practiceTarget': 'Objectif d’essais · PB local',
  'race.tempSummary': '{car} · Piste {trackTemp}°C / Air {airTemp}°C',
  'race.runThreeClean': 'Enchaînez trois tours propres consécutifs sous',
  'race.slowerThanPb':
    '{pct} % plus lent que votre record personnel de {pb}.',
  'race.lapsWithinTarget':
    '{met} sur {total} tours valides dans l’objectif sur cette session.',
  'race.bestStreak': 'Meilleure série',
  'race.consecutiveLap': '{n} tour consécutif',
  'race.consecutiveLaps': '{n} tours consécutifs',
  'race.targetNextPace': 'Objectif atteint. Passez au palier supérieur.',
  'race.targetFullStint':
    'Objectif atteint. Essayez de le tenir sur un relais complet.',
  'race.completeValidTarget':
    'Réalisez un tour valide pour définir un objectif de rythme.',
  'race.estimateTitle': 'Estimation de course',
  'race.customDurationNotice':
    'La durée personnalisée remplace la durée prévue au calendrier.',
  'race.basedOnValid':
    'Basé sur les tours valides avec relevé carburant de cette session.',
  'race.avgLap': 'Tour moyen',
  'race.fuelPerLap': 'Carburant par tour',
  'race.vePerLap': 'VE par tour',
  'race.durationMin': 'Durée (min)',
  'race.reserveLaps': 'Réserve (tours)',
  'race.tankL': 'Réservoir (L)',
  'race.estimatedFuelHeader':
    'Carburant estimé · {laps} tours + {reserve} réserve',
  'race.startFuel': 'Carburant départ',
  'race.estimatedStops': 'Arrêts estimés',
  'race.stintLimitVe':
    'Jusqu’à {laps} tours par relais, limité par l’Énergie Virtuelle (VE).',
  'race.stintLimitTank':
    'Jusqu’à {laps} tours par relais, limité par la capacité du réservoir.',
  'race.enterTankHint':
    'Indiquez la capacité du réservoir (5–250 L) pour estimer le départ et les arrêts.',
  'race.rulesDisclaimer':
    'Vérifiez le règlement de la course et le tour de formation. Temps aux stands et arrêts obligatoires exclus.',
  'race.invalidInputs':
    'Saisissez entre 1 et 1 440 minutes entières et 0 à 5 tours de réserve.',
  'race.needFuelLap':
    'Enregistrez un tour complet et valide avec consommation de carburant pour estimer la course.',

  'daily.title': 'Courses quotidiennes (Daily Races)',
  'daily.checking': 'Vérification…',
  'daily.checkUpdates': 'Vérifier les mises à jour',
  'daily.scheduleNote':
    'Calendrier communautaire · LMU Tools / LMU Schedule · {tz} · Confirmez les horaires dans RaceControl.',
  'daily.expired':
    'Le calendrier publié a expiré. Vérifiez les mises à jour ou ajoutez une session ci-dessous.',
  'daily.calendarChecked': 'Calendrier vérifié.',
  'daily.noVerifiedUpdate':
    'Aucune mise à jour vérifiée disponible. Conservation des courses enregistrées.',
  'daily.storageUnavailable':
    'Stockage local indisponible. Les modifications seront perdues en quittant cet écran.',
  'daily.filterSeriesAria': 'Filtrer les séries',
  'daily.allSeries': 'Toutes les séries',
  'daily.dailyRaceAria': 'Course quotidienne',
  'daily.savedTag': ' · Enregistrée',
  'daily.startsInMin': 'Dans {min} min',
  'daily.chooseRecording':
    'Choisissez votre enregistrement et vérifiez la catégorie et le tracé avant de planifier.',
  'daily.practiceRecordingAria': 'Session d’essais',
  'daily.prepareRace': 'Préparer la course de {min} min',
  'daily.recordToPersonalize':
    'Enregistrez un tour à {track} dans une voiture éligible pour personnaliser cette course.',
  'daily.removeSaved': 'Supprimer cette course',
  'daily.addFromRaceControl': 'Ajouter une course depuis RaceControl',
  'daily.fillAllFields':
    'Remplissez tous les champs et choisissez un horaire local futur.',
  'daily.removeFirst': 'Supprimez d’abord une course enregistrée.',
  'daily.field.series': 'Série',
  'daily.field.track': 'Circuit',
  'daily.field.layout': 'Tracé',
  'daily.field.classes': 'Catégories',
  'daily.field.minutes': 'Durée (min)',
  'daily.field.start': 'Départ · heure locale',
  'daily.saveLocally': 'Enregistrer en local',
  'daily.planPrefix': 'Plan · {name} · {time}',
  'daily.startedTag': ' · Démarrée',
  'daily.clearPlan': 'Effacer le plan',

  // ===== Setup Manager =====
  'setup.libraryTitle': 'Bibliothèque de setups',
  'setup.desktopOnly':
    'Ouvrez PITWALL Desktop pour lire et créer vos setups LMU locaux. L’aperçu navigateur ne peut pas accéder à vos fichiers Steam.',
  'setup.savedNotice':
    '{track} / {file} enregistré. Chargez ce nouveau setup dans le garage LMU.',
  'setup.filterAria': 'Filtrer les setups',
  'setup.filterPlaceholder': 'Circuit, voiture ou fichier',
  'setup.countOf': '{visible} sur {total} setups',
  'setup.emptyHint':
    'Enregistrez un setup de base dans le garage LMU puis actualisez.',
  'setup.unsupported': 'Format non pris en charge',
  'setup.reading': 'Lecture du setup…',
  'setup.base': 'Base · {track} / {file}',
  'setup.editHint':
    'Modifiez les indices du jeu. Les libellés affichent la valeur d’origine. Vérifiez les plages et unités dans LMU avant de prendre la piste.',
  'setup.symmetricHint':
    'Les modifications gauche et droite sont synchronisées.',
  'setup.newName': 'Nom du nouveau setup',
  'setup.saveTo': 'Enregistrer dans',
  'setup.trackChanged':
    'Circuit modifié. Vérifiez la voiture, le pack aéro et les rapports de boîte dans LMU.',
  'setup.sectionAria': 'Section',
  'setup.allSections': 'Toutes les sections',
  'setup.searchAria': 'Rechercher des paramètres',
  'setup.searchPlaceholder': 'Chercher un paramètre',
  'setup.noMatches': 'Aucun paramètre correspondant.',
  'setup.exactCopy': 'Copie exacte',
  'setup.resetEdits': 'Réinitialiser',
  'setup.saveNew': 'Enregistrer le setup',
  'setup.previewChanges': 'Prévisualiser',

  // ===== Shared HUD Widgets & Catalog =====
  'widget.inputs.name': 'Pédales Pro & RPM',
  'widget.inputs.desc':
    'Courbe de pédales 60 fps avec fantôme prédictif, LEDs RPM, rapport, volant et barres temps réel.',
  'widget.inputs.title': 'Pédales',
  'widget.inputs.accent': 'PRO',
  'widget.inputs.ghost': 'FANTÔME',

  'widget.brake.name': 'Coach Freinage',
  'widget.brake.desc':
    'Décompte du point de freinage de référence, comparaison de pression et vitesse/rapport en direct.',
  'widget.brake.title': 'Coach',
  'widget.brake.accent': 'FREIN',
  'widget.brake.noPbYet': 'AUCUN PB',
  'widget.brake.recordingRef': 'ENREG. RÉF.',
  'widget.brake.emptyHint':
    'Faites 1 tour propre sur ce circuit pour activer les repères de freinage PB',
  'widget.brake.stage.brake_now': 'FREINE !',
  'widget.brake.stage.braking': 'FREINAGE',
  'widget.brake.stage.prepare': 'PRÉPARE',
  'widget.brake.stage.approaching': 'APPROCHE',
  'widget.brake.stage.idle': 'LIBRE',
  'widget.brake.target': 'CIBLE',
  'widget.brake.you': 'VOUS',
  'widget.brake.ref': 'RÉF',
  'widget.brake.spd': 'VIT',
  'widget.brake.gear': 'RAP',

  'widget.radar.name': 'Radar de proximité',
  'widget.radar.desc':
    'Radar d’angles morts 360° avec arcs de danger dynamiques gauche/droite en côte-à-côte.',
  'widget.radar.title': 'Radar',
  'widget.radar.accent': '360°',
  'widget.radar.noData': 'AUCUNE DONNÉE',
  'widget.radar.holdLine': 'TIENS TA LIGNE',
  'widget.radar.clear': 'LIBRE',

  'widget.delta.name': 'Barre de Delta',
  'widget.delta.desc':
    'Barre delta esports, temps au tour estimé et alerte hors-piste par rapport au meilleur tour.',
  'widget.delta.title': 'Delta',
  'widget.delta.accent': 'TOUR',
  'widget.delta.offTrack': 'HORS PISTE',
  'widget.delta.estLap': 'TOUR EST.',
  'widget.delta.best': 'MEILL.',
  'widget.delta.last': 'DERN.',

  'widget.relative.name': 'Relatif multiclasse',
  'widget.relative.desc':
    'Voitures devant et derrière en piste avec badges HYP/P2/GT3 et écarts de tours.',
  'widget.relative.title': 'Relatif',
  'widget.relative.accent': 'MULTI',
  'widget.relative.carsTag': '{count} VOIT.',
  'widget.relative.waiting': 'En attente des données de trafic en piste…',

  'widget.standings.name': 'Classement en direct',
  'widget.standings.desc':
    'Classement multiclasse avec position globale/catégorie, meilleurs tours, écarts et stands.',
  'widget.standings.title': 'Classement',
  'widget.standings.accent': 'DIRECT',
  'widget.standings.posTag': '{count} POS',
  'widget.standings.waiting': 'En attente du classement…',
  'widget.standings.pit': 'STAND',
  'widget.standings.lead': 'TÊTE',

  'widget.map.name': 'Carte du circuit',
  'widget.map.desc':
    'Tracé réel du circuit avec positions en direct du peloton colorées par catégorie.',
  'widget.map.title': 'Carte',
  'widget.map.accent': 'CIRCUIT',
  'widget.map.mapping': 'CARTO T1…',
  'widget.map.you': '● VOUS',

  'widget.tires.name': 'Pneus, freins & dégâts',
  'widget.tires.desc':
    'Températures surface + carcasse, chauffe disques de frein, gomme, usure et dégâts 8 zones.',
  'widget.tires.title': 'Pneus & Freins',
  'widget.tires.accent': 'PRO',
  'widget.tires.allCompound': 'TOUS · {cmp}',
  'widget.tires.frontCompound': 'AV · {cmp}',
  'widget.tires.rearCompound': 'AR · {cmp}',
  'widget.tires.detached': 'PIÈCE ARRACHÉE',
  'widget.tires.heavyDmg': 'DÉGÂTS LOURDS',
  'widget.tires.lightDmg': 'DÉGÂTS LÉGERS',
  'widget.tires.clean': 'VOITURE SAINE',
  'widget.tires.brakeTitle': 'Frein {temp}°C',
  'widget.tires.estTitle': 'Estimé · Cœur {core}°C · Surface {surf}°C',
  'widget.tires.core': 'CŒUR',
  'widget.tires.surf': 'SURF',
  'widget.tires.body': 'CARROSS.',

  'widget.weather.name': 'Météo & drapeaux',
  'widget.weather.desc':
    'Pluie en direct, humidité piste, adhérence, vent et drapeaux secteurs / FCY.',
  'widget.weather.title': 'Météo & Drapeaux',
  'widget.weather.accent': 'PISTE',
  'widget.weather.noData': 'AUCUNE DONNÉE',
  'widget.weather.noWeatherData': 'AUCUNE DONNÉE MÉTÉO',
  'widget.weather.redFlag': 'DRAPEAU ROUGE',
  'widget.weather.raceHaltRed': 'COURSE STOPPÉE · ROUGE',
  'widget.weather.fcyFull': 'FULL COURSE YELLOW',
  'widget.weather.yellowSectors': 'JAUNE · {sectors}',
  'widget.weather.greenClear': 'VERT · PISTE LIBRE',
  'widget.weather.rain': 'PLUIE',
  'widget.weather.wetness': 'HUMIDITÉ',
  'widget.weather.trk': 'PISTE',
  'widget.weather.air': 'AIR',
  'widget.weather.wind': 'VENT',
  'widget.weather.grip': 'GRIP',
  'widget.weather.sky': 'CIEL',
  'widget.weather.grip.0': 'VERTE',
  'widget.weather.grip.1': 'FAIBLE',
  'widget.weather.grip.2': 'MOY.',
  'widget.weather.grip.3': 'ÉLEVÉ',
  'widget.weather.grip.4': 'SAT.',
  'widget.weather.sky.0': 'DÉGAGÉ',
  'widget.weather.sky.1': 'VOILÉ',
  'widget.weather.sky.2': 'PEU NUAGEUX',
  'widget.weather.sky.3': 'TRÈS NUAGEUX',
  'widget.weather.sky.4': 'COUVERT',
  'widget.weather.sky.5': 'BRUINE',
  'widget.weather.sky.6': 'PLUIE FINE',
  'widget.weather.sky.7': 'COUVERT · PLUIE',
  'widget.weather.sky.8': 'PLUIE',
  'widget.weather.sky.9': 'FORTE PLUIE',
  'widget.weather.sky.10': 'ORAGE',
  'widget.weather.wet.dry': 'SEC',
  'widget.weather.wet.damp': 'HUMIDE',
  'widget.weather.wet.wet': 'MOUILLÉ',
  'widget.weather.wet.soaked': 'DÉTREMPÉ',

  'widget.lmu_hud.name': 'LMU Limites & LiCo',
  'widget.lmu_hud.desc':
    'Compteur de points limites de piste, jauge Lift-and-Coast et alertes surchauffe/stands.',
  'widget.lmu_hud.title': 'Course',
  'widget.lmu_hud.accent': 'LMU',
  'widget.lmu_hud.penaltyRisk': 'RISQUE PÉNALITÉ',
  'widget.lmu_hud.trackLimits': 'LIMITES DE PISTE',
  'widget.lmu_hud.liftAndCoast': 'LIFT & COAST',
  'widget.lmu_hud.coast': 'ROUE LIBRE ',
  'widget.lmu_hud.lapUnknown': 'TOUR --',
  'widget.lmu_hud.lapInvalid': 'TOUR INVALIDE',
  'widget.lmu_hud.lapValid': 'TOUR VALIDE',
  'widget.lmu_hud.pitLimiter': 'LIMITEUR STANDS',
  'widget.lmu_hud.overheat': 'SURCHAUFFE',

  'widget.fuel.name': 'Calcul Carburant',
  'widget.fuel.desc':
    'Niveau du réservoir, conso par tour et tours restants estimés.',
  'widget.fuel.title': 'Carburant',
  'widget.fuel.accent': 'CALCUL',
  'widget.fuel.tag': 'STRATÉGIE',
  'widget.fuel.inTank': 'RÉSERVOIR',
  'widget.fuel.lapsLeft': 'TOURS REST.',
  'widget.fuel.perLap': '/TOUR',
  'widget.fuel.capacity': 'CAPACITÉ',

  'widget.energy.name': 'Énergie & Hybride',
  'widget.energy.desc':
    'Énergie virtuelle (VE) LMU, batterie SoC et déploiement/régénération hybride.',
  'widget.energy.title': 'Énergie',
  'widget.energy.accent': 'HYBRIDE',
  'widget.energy.regen': 'RÉGÉN {kw} kW',
  'widget.energy.deploy': 'DÉPLOIEMENT',
  'widget.energy.idle': 'INACTIF',
  'widget.energy.ice': 'THERM.',
  'widget.energy.virtualEnergy': 'ÉNERGIE VIRTUELLE',
  'widget.energy.batterySoc': 'BATTERIE SoC',
  'widget.energy.fuel': 'CARBU',
  'widget.energy.map': 'MAP',

  'widget.electronics.name': 'Électronique',
  'widget.electronics.desc':
    'TC, TC Slip/Cut, ABS, répartition de freinage (BB) et cartographie moteur en direct.',
  'widget.electronics.title': 'Électronique',
  'widget.electronics.accent': 'VOITURE',
  'widget.electronics.live': 'DIRECT',
  'widget.electronics.bias': 'BB',
  'widget.electronics.map': 'MAP',

  // ===== Analysis, Stint Report, Track Map & 2D Ghost Replay =====
  'analysis.loadError': 'Impossible d’ouvrir cet enregistrement.',
  'analysis.exportNotice':
    'Session exportée en JSON — déposez-la sur app.pitwalloverlay.com/analyze à tout moment.',
  'analysis.shareNotConfigured':
    'Le partage par lien n’est pas configuré dans cette version. Utilisez Exporter JSON pour ouvrir votre session sur app.pitwalloverlay.com/analyze.',
  'analysis.shareCopied': 'Lien de partage copié dans le presse-papiers :',
  'analysis.shareCreated': 'Lien de partage créé :',
  'analysis.shareFailed': 'Échec de l’envoi de la session partagée.',
  'analysis.exportJson': 'Exporter JSON',
  'analysis.exportJsonTitle':
    'Télécharger cette session en fichier JSON autonome',
  'analysis.uploading': 'Envoi…',
  'analysis.shareLink': 'Partager le lien',
  'analysis.shareLinkTitle':
    'Envoi volontaire pour générer un lien partageable app.pitwalloverlay.com/s/:id',
  'analysis.openingLmu': 'Ouverture de l’enregistrement LMU…',
  'analysis.completeLmuLap':
    'Faites un tour sur LMU pour planifier votre première course.',
  'analysis.pbTraceUnavailable':
    'Tracé du PB indisponible. Affichage des tours de la session.',
  'analysis.loadingPb': 'Chargement du record personnel…',
  'analysis.sampleSubtitle': 'Relais démo LMU · roulez pour enregistrer',
  'analysis.savedLocally': '{count} enregistrée(s) en local',

  'analysis.sessionsTitle': 'Sessions enregistrées',
  'analysis.savedCount': '{count} enregistrée(s)',
  'analysis.deleteSession': 'Supprimer la session',
  'analysis.lapsTitle': 'Tours (A vs B)',
  'analysis.lapsSub': 'Choisissez la Référence (A) et le Comparé (B)',
  'analysis.pbActive': 'A · Record personnel',
  'analysis.usePb': 'Utiliser le PB',
  'analysis.partial': 'PARTIEL',
  'analysis.off': 'HORS PISTE',
  'analysis.demoData': 'DONNÉES DÉMO',
  'analysis.trackAirTemps': 'Piste {track}°C / Air {air}°C',
  'analysis.refLapLabel': 'RÉF · TOUR {lap}',
  'analysis.pbLapLabel': 'PB · TOUR {lap}',
  'analysis.cmpLapLabel': 'CMP · TOUR {lap}',
  'analysis.tab.report': 'Rapport',
  'analysis.tab.charts': 'Courbes',
  'analysis.tab.replay': 'Replay 2D',
  'analysis.crosshairHint':
    'Survolez la carte du circuit ou une courbe pour inspecter distance, delta, vitesse, pédales et énergie.',
  'analysis.chart.deltaTitle': 'Delta cumulé (B vs A)',
  'analysis.chart.deltaUnit': 's · sous 0 = B plus rapide',
  'analysis.chart.speedTitle': 'Vitesse',
  'analysis.chart.pedalsTitle': 'Pédales — Accélérateur & Frein',
  'analysis.chart.pedalsLegend': 'Vert = ACC · Rouge = FREIN (pointillés = B)',
  'analysis.chart.steeringTitle': 'Angle volant',
  'analysis.chart.steeringUnit': 'deg',
  'analysis.chart.veSocTitle': 'Énergie virtuelle & SoC',
  'analysis.chart.veTitle': 'Énergie virtuelle',
  'analysis.chart.avgTyreTempTitle': 'Temp. moyenne pneus',

  'trackMap.title': 'Carte du circuit',
  'trackMap.subCompare': 'Carte de delta · B vs A',
  'trackMap.subSingle': 'Tracé enregistré',
  'trackMap.bFaster': 'B plus rapide',
  'trackMap.bSlower': 'B plus lent',
  'trackMap.sfWhite': 'D/A blanc',
  'trackMap.lapA': 'Tour A',
  'trackMap.pickLapB': 'Choisissez un Tour B pour le delta',
  'trackMap.emptyHint':
    'Aucune coordonnée de circuit dans cette session. Faites un nouveau tour sur LMU pour enregistrer le tracé réel et la carte de delta.',

  'stint.grade.S': 'PRÊT POUR LA COURSE',
  'stint.grade.A': 'SOLIDE RELAIS',
  'stint.grade.B': 'BONNE BASE',
  'stint.grade.C': 'EN PROGRESSION',
  'stint.focus.braking': 'FREINAGE',
  'stint.focus.apex': 'POINT DE CORDE',
  'stint.focus.exit': 'SORTIE VIRAGE',
  'stint.focus.clean': 'PROPRE',
  'stint.brakeMatch': 'Identique',
  'stint.brakeEarly': '+{m}m tôt',
  'stint.brakeLate': '{m}m tard',
  'stint.card.brake': 'FREIN',
  'stint.card.apex': 'CORDE',
  'stint.card.exit': 'SORTIE',
  'stint.card.replayCorner': 'Replay 2D T{corner}',
  'stint.card.traces': 'Tracés',
  'stint.heroEyebrow': 'DÉBRIEFING DE RELAIS · {grade}',
  'stint.trackCorners': '{km} km · {count} virages',
  'stint.newPb': '★ NOUVEAU PB LOCAL SUR CE COMBO',
  'stint.offPb': '+{gap}s derrière votre PB local ({pb})',
  'stint.kpi.bestValid': 'MEILLEUR TOUR VALIDE',
  'stint.kpi.cleanLaps': '{valid}/{complete} tours propres',
  'stint.kpi.theoretical': 'MEILLEUR THÉORIQUE',
  'stint.kpi.unlocked': '−{gain}s à gagner sur ce relais',
  'stint.kpi.nearLimit': 'Proche de votre limite sur ce relais',
  'stint.kpi.consistency': 'RÉGULARITÉ (σ)',
  'stint.kpi.need4Laps': '4+ tours propres requis pour la tendance',
  'stint.kpi.improving': 'En progrès ({delta})',
  'stint.kpi.dropoff': 'Baisse de rythme ({delta})',
  'stint.kpi.steady': 'Stable ({delta})',
  'stint.kpi.burnPerLap': 'CONSO / TOUR',
  'stint.kpi.vePerLap': 'VE {ve}%/tour',
  'stint.kpi.brakeSpread': 'Frein ±{m}m',
  'stint.kpi.localAvg': 'Moyenne du relais',
  'stint.scorecardTitle': 'Bilan pilote',
  'stint.scorecardTag': 'MÉTRIQUES PERSONNELLES DU RELAIS',
  'stint.nextFocus': 'AXES DU PROCHAIN RELAIS',
  'stint.progressionTitle': 'Progression du rythme',
  'stint.progressionSub':
    'Cliquez sur un tour complet pour le comparer à la Réf (T{lap})',
  'stint.legendBest': 'Meill.',
  'stint.legendCmp': 'Cmp',
  'stint.legendInv': 'Inv.',
  'stint.lapTooltip': 'Tour {lap} : {time}{invalid}{delta}',
  'stint.invalidSuffix': ' (invalide)',
  'stint.needOneFullLap':
    'Complétez au moins 1 tour entier pour afficher la progression du relais.',
  'stint.topLossesTitleRef':
    'Principales pertes — Tour {cmp} vs Réf Tour {ref}',
  'stint.topLossesTitlePb': 'Principales pertes — Tour {cmp} vs PB Tour {ref}',
  'stint.cornerBreakdownTitle': 'Analyse virage par virage',
  'stint.topLossesSubCompare':
    'Survolez un virage pour le situer sur la carte, ou ouvrez directement le Replay fantôme 2D.',
  'stint.topLossesSubSingle':
    'Sélectionnez un second tour (B) à gauche pour comparer freinages, vitesse de corde et relances.',
  'stint.matchedAllCorners':
    'Le tour {cmp} a égalé ou battu le tour de référence {ref} dans chaque virage détecté !',
  'stint.pickLapBHint':
    'Choisissez un tour comparé (B) dans la liste pour voir les 3 virages les plus coûteux.',
  'stint.fastestSectors': 'MEILLEURS SECTEURS DU TOUR {lap}',
  'stint.allCorners': 'Tous les virages (T1–T{count})',
  'stint.syncedReplay': 'SYNCHRONISÉ AVEC LE REPLAY 2D',
  'stint.col.corner': 'VIRAGE',
  'stint.col.refApex': 'CORDE RÉF',
  'stint.col.brakeDelta': 'FREIN Δ',
  'stint.col.apexDelta': 'CORDE Δ',
  'stint.col.exitDelta': 'SORTIE Δ',
  'stint.col.timeDelta': 'TEMPS Δ',
  'stint.col.focus': 'AXE',
  'stint.col.inspect': 'INSPECTER',

  // Stint report engine dynamic sentences
  'stintEngine.brakedEarlier': 'Freinage {m}m plus tôt',
  'stintEngine.brakedLater': 'Freinage {m}m plus tard',
  'stintEngine.apexSpeed': '{delta} km/h corde',
  'stintEngine.fullGasLater': 'plein gaz {m}m plus tard',
  'stintEngine.fullGasEarlier': 'plein gaz {m}m plus tôt',
  'stintEngine.exitSpeed': '{delta} km/h sortie',
  'stintEngine.matchedCleanly': 'Rythme de référence égalé proprement',
  'stintEngine.slowerLine': 'Trajectoire légèrement plus lente dans le virage',
  'stintEngine.strongerMomentum': 'Meilleure vitesse conservée dans le virage',
  'stintEngine.apexOnly': 'Corde {kmh} km/h',
  'stintEngine.axis.cleanliness': 'Limites de piste',
  'stintEngine.axis.cleanlinessDetail': '{valid}/{complete} tours complets valides',
  'stintEngine.axis.cleanlinessEmpty': 'Aucun tour complet',
  'stintEngine.axis.consistency': 'Régularité',
  'stintEngine.axis.consistencyDetail': '±{sec}s σ sur {laps} tours',
  'stintEngine.axis.consistencyEmpty': 'Faites 2+ tours valides pour mesurer σ',
  'stintEngine.axis.braking': 'Répétabilité freinage',
  'stintEngine.axis.brakingDetail': '±{m}m d’écart moyen au freinage',
  'stintEngine.axis.brakingEmpty':
    'Faites 2+ tours valides pour mesurer les repères',
  'stintEngine.axis.execution': 'Exécution du rythme',
  'stintEngine.axis.executionDetail': '+{sec}s en moyenne vs meilleur tour',
  'stintEngine.axis.executionEmpty': 'Tour de référence enregistré',
  'stintEngine.focusPhrase.braking': 'le point de freinage',
  'stintEngine.focusPhrase.apex': 'la vitesse minimale au point de corde',
  'stintEngine.focusPhrase.exit': 'la réaccélération en sortie',
  'stintEngine.takeaway.priorityCorner':
    'Virage prioritaire : T{corner} (+{delta}s) — travaillez {focus} ({summary}).',
  'stintEngine.takeaway.potential':
    'Vos meilleurs virages individuels de ce relais débloquent déjà −{gain}s sans toucher au setup.',
  'stintEngine.takeaway.brakeSpread':
    'Vos points de freinage varient de ±{m}m — fixer un repère visuel resserrera immédiatement vos chronos.',
  'stintEngine.takeaway.invalidLaps':
    '{invalid} sur {complete} tours complets ont été invalidés — gardez une marge sur les vibreurs de sortie pour préserver vos points LMU.',
  'stintEngine.takeaway.improving':
    'Belle progression : votre seconde moitié de relais est en moyenne {sec}s/tour plus rapide que le début.',
  'stintEngine.takeaway.dropoff':
    'Le rythme a chuté de +{sec}s/tour en seconde moitié — surveillez les températures avant et le dégressif sur les longs relais.',

  // 2D Ghost Replay
  'replay.unavailableTitle': 'Replay fantôme 2D indisponible pour cette session',
  'replay.unavailableDesc':
    'Cette session ne contient pas de coordonnées `(x, z)` du circuit. Enregistrez un nouveau relais sur LMU (v1.2+) ou ouvrez la démo du Mans pour tester le Replay 2D.',
  'replay.cornerLabel': 'VIRAGE {index}',
  'replay.circuitLabel': 'CIRCUIT',
  'replay.zonesCount': '{count} zones',
  'replay.zoom': 'ZOOM',
  'replay.pause': 'Pause',
  'replay.play': 'Lecture',
  'replay.delta': 'Delta',
  'replay.headingUp': 'Cap en haut',
  'replay.northUp': 'Nord en haut',
  'replay.syncTime': 'Temps',
  'replay.syncDist': 'Dist.',
  'replay.jumpCorner': 'Aller au virage {index}',

  // ===== Web App =====
  'web.nav.lapAnalysis': 'Analyse de tours',
  'web.nav.liveHudDemo': 'Démo HUD en direct',
  'web.nav.downloadDesktop': 'Télécharger Desktop',
  'web.topbar.title': 'Télémétrie SimRacing',
  'web.topbar.dashboard': ' — Tableau de bord',
  'web.topbar.mockFeed': 'Flux simulé',
  'web.analyze.dropLead': 'Déposez une session PITWALL',
  'web.analyze.dropOr': 'ou',
  'web.analyze.dropTail': 'n’importe où sur cette page',
  'web.analyze.dropSub':
    '100 % côté client dans votre navigateur — rien n’est envoyé tant que vous ne cliquez pas sur Partager le lien.',
  'web.analyze.importBtn': 'Importer une session JSON',
  'web.analyze.leMansDemo': 'Démo Le Mans',
  'web.analyze.loadedOne': '« {track} » chargé ({laps} tours).',
  'web.analyze.loadedMany': '{count} sessions télémétriques chargées.',
  'web.analyze.parseError': 'impossible de lire le JSON de session',
  'web.analyze.demoLoaded':
    'Session démo Hypercar LMU sur le Circuit de la Sarthe chargée.',
  'web.analyze.shareNotConfigured':
    'Le partage par lien n’est pas configuré dans cette version — utilisez Exporter JSON pour sauvegarder et partager votre fichier.',
  'web.analyze.shareReady': 'Lien de partage prêt :',
  'web.analyze.shareFailed': 'Échec de la création du lien de partage.',
  'web.analyze.sharing': 'Partage…',
  'web.analyze.loadedSessions': 'Sessions chargées',
  'web.analyze.demoSub': 'Relais démo · déposez un .json pour comparer',
  'web.analyze.loadedBrowser': '{count} chargée(s) dans le navigateur',

  'web.shared.loading': 'Chargement du relais partagé…',
  'web.shared.unconfiguredBadge': 'PARTAGE CLOUD NON CONFIGURÉ',
  'web.shared.unconfiguredTitlePrefix': 'Le lien partagé',
  'web.shared.unconfiguredTitleSuffix': 'est indisponible en mode hors ligne',
  'web.shared.unconfiguredDescPrefix':
    'Cette version web locale n’a pas de serveur de partage configuré. Vous pouvez néanmoins analyser n’importe quel fichier',
  'web.shared.unconfiguredDescMid': 'ou',
  'web.shared.unconfiguredDescSuffix':
    'exporté directement dans votre navigateur.',
  'web.shared.openAnalyzer': 'Ouvrir l’analyseur local & la démo',
  'web.shared.errorBadge': 'SESSION INDISPONIBLE',
  'web.shared.errorTitle': 'Impossible de charger la session partagée',
  'web.shared.errorFallback': 'Impossible de charger la session partagée.',
  'web.shared.goToAnalysis': 'Aller à l’analyse de tours',
  'web.shared.downloadJson': 'Télécharger JSON',
  'web.shared.linkCopied': 'Lien copié',
  'web.shared.copyLink': 'Copier le lien',
  'web.shared.bannerBadge': 'RELAIS PARTAGÉ',
  'web.shared.bannerInspecting': 'Analyse de',
  'web.shared.bannerLaps': '{count} tours',
  'web.shared.bannerTail':
    'enregistrés avec PITWALL. Survolez la carte ou une courbe pour comparer Référence (A) et Comparé (B).',
  'web.shared.compareOwn': 'Comparer votre propre JSON →',

  'web.hud.liveHud': 'HUD en direct',
  'web.hud.speed': 'Vitesse',
  'web.hud.gear': 'Rapport',
  'web.hud.rpm': 'RPM',
  'web.hud.throttle': 'Accélérateur',
  'web.hud.brake': 'Frein',
  'web.hud.clutch': 'Embrayage',
  'web.hud.lapTimes': 'Temps au tour',
  'web.hud.lap': 'Tour',
  'web.hud.current': 'Actuel',
  'web.hud.last': 'Dernier',
  'web.hud.best': 'Meilleur',
  'web.hud.delta': 'Delta',
  'web.hud.tyres': 'Pneus',
  'web.hud.fuel': 'Carburant',
  'web.hud.position': 'Position P{pos}',
  'web.hud.sessionAnalysis': 'Analyse de session',
  'web.hud.localAnalyzerTitle': 'Analyseur JSON local',
  'web.hud.localAnalyzerPrefix':
    'Déposez n’importe quel fichier JSON PITWALL dans la vue',
  'web.hud.localAnalyzerSuffix':
    'pour comparer vos courbes et le Replay fantôme 2D dans votre navigateur.',
};
