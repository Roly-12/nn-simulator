# Applications N&N Groupe

Ce dépôt contient plusieurs applications web indépendantes. Les applications N&N partagent le logo et les icônes de `assets/` :

| Application | Adresse | Rôle |
|---|---|---|
| Simulateur de prêt N&N Investissement | `index.html` (racine) | Calcul d'un prêt de courte durée |
| **N&N Suivi** | `suivi/index.html` | Suivi des dépenses, épargne et investissements réguliers |
| **Nos sorties** | `sorties/index.html` | Agenda personnel des sorties en couple, avec photos et vidéos |

---

# N&N Suivi

Application personnelle de suivi budgétaire, en français et en FCFA, utilisable sur téléphone (installable sur l'écran d'accueil, fonctionne hors ligne) et sur ordinateur.

Adresse : https://roly-12.github.io/nn-simulator/suivi/

- **Jusqu'à 5 comptes** (pour vous et les personnes dont vous gérez le budget), chacun avec ses propres données, et une **vue d'ensemble** de tous les comptes
- **Moyens de paiement** par compte (espèces, mobile money, banque…) avec leur solde, **transferts** (retrait, dépôt, avec frais) et correction du solde réel
- **Dépenses et revenus** par catégorie, modifiables ; export Excel (CSV)
- **Opérations automatiques** (salaire, loyer, abonnements…) ajoutées toutes seules à leur date
- **Report du reste** d'un mois sur le mois suivant (jamais vers un mois passé), en totalité ou en partie ; le mois suivant peut à son tour reporter son reste. L'argent ne bouge pas des moyens de paiement.
- **Budgets mensuels** par catégorie, avec alerte à 80 % et en cas de dépassement
- **Épargne par objectifs** : progression, montant à épargner chaque mois ; la somme « déjà épargnée » avant N&N Suivi ne compte pas dans l'épargne du mois
- **Investissements réguliers** à date fixe : retards signalés, **montant réellement versé** et date réelle au moment de cocher « Fait », **valeur actuelle** et gain ou perte, projection, rappels dans l'agenda (.ics)
- **Tableau de bord** du mois et **graphique** sur 6 ou 12 mois (revenus, dépenses, épargne), avec tableau des chiffres
- **Conseils personnalisés** et **astuces**
- **Code PIN** (4 à 6 chiffres) demandé à l'ouverture et après une minute en arrière-plan. Le code n'est pas stocké en clair, mais les données ne sont pas chiffrées.
- **Sauvegarde / restauration** dans un fichier, avec rappel ; les données restent sur l'appareil, rien n'est envoyé sur internet

| Fichier | Rôle |
|---|---|
| `suivi/core.js` | Calculs (fonctions pures, testées dans `test/suivi.test.js`) |
| `suivi/lock.js` | Code PIN (empreinte SHA-256) et écran de verrouillage |
| `suivi/ui.js` | Outils d'affichage : fenêtres de saisie, graphique |
| `suivi/app.js` | Interface |
| `suivi/sw.js` | Fonctionnement hors ligne. **Changer `VERSION` (et les `?v=` de `index.html`) à chaque mise à jour** pour que les téléphones la reçoivent |
| `suivi/index.html`, `suivi/style.css`, `suivi/manifest.webmanifest` | Page, mise en forme, installation |

---

# Nos sorties

Agenda personnel des sorties à deux, en français, utilisable sur téléphone (installable sur l'écran d'accueil, **fonctionne hors ligne**) et sur ordinateur.

Adresse : https://roly-12.github.io/nn-simulator/sorties/

- **Agenda** du mois : chaque jour avec une sortie porte un cœur ; prochaine sortie (« Dans 3 jours ») et dernière sortie (« Il y a 5 jours ») en haut
- Pour chaque sortie : nom, date, heure, lieu, **catégorie** (restaurant, cinéma, balade, soirée, expo / concert, voyage, sport, soirée à la maison, autre), **note en cœurs**, dépense en FCFA, souvenir écrit
- **Photos et vidéos** pour chaque sortie : choisies depuis la galerie du téléphone, gardées sur l'appareil (IndexedDB), photos réduites à 1600 px pour économiser la place, vidéos gardées telles quelles ; visionneuse plein écran (glisser pour passer à la suivante)
- **Souvenirs** : toutes les sorties passées par mois, avec recherche sans tenir compte des accents et filtre par catégorie
- **Idées** de sorties à faire, à « Planifier » d'un geste
- **Bilan** de l'année : nombre de sorties, note moyenne, photos et vidéos, dépenses, mois par mois, catégorie préférée, plus belle sortie
- **Nous deux** : prénoms et date de début (« ensemble depuis 2 ans, 9 mois et 7 jours »)
- **À deux, sur deux téléphones** : « Envoyer mes sorties » crée un fichier à envoyer (WhatsApp, e-mail…) ; l'autre l'ouvre avec « Recevoir ses sorties ». Les sorties sont **fusionnées** (la dernière modification gagne, les suppressions passent aussi chez l'autre), photos et vidéos comprises, sans rien envoyer à un serveur
- **Synchronisation en direct** du texte entre les deux téléphones (facultative, avec un espace Supabase gratuit : voir `sorties/SYNCHRO.md`) : chacun son compte, un code pour rejoindre l'espace de l'autre, mises à jour en direct, file d'attente hors ligne envoyée au retour du réseau. **Les photos et vidéos ne sont jamais envoyées sur internet** : chaque téléphone garde les siennes. Seules les deux personnes de l'espace ont accès aux données (règles d'accès dans `sorties/supabase.sql`)
- **Code PIN** propre à l'application ; **sauvegarde / restauration** dans un fichier, photos et vidéos comprises (une ligne par fichier, lue par morceaux pour supporter les grosses sauvegardes). Rien n'est envoyé sur internet.

| Fichier | Rôle |
|---|---|
| `sorties/core.js` | Calculs (fonctions pures, testées dans `test/sorties.test.js`) |
| `sorties/media.js` | Photos et vidéos : stockage IndexedDB, réduction, miniatures, sauvegarde |
| `sorties/lock.js` | Code PIN (repris de N&N Suivi) |
| `sorties/sync.js` | Synchronisation en direct du texte (file d'attente, réception) |
| `sorties/supabase.sql`, `sorties/SYNCHRO.md`, `sorties/config.js` | Installation de l'espace en ligne, guide, adresse et clé publique |
| `sorties/vendor/` | Bibliothèque Supabase (supabase-js 2.119.2), gardée ici pour marcher hors ligne |
| `sorties/app.js` | Interface |
| `sorties/sw.js` | Hors ligne. **Changer `VERSION` (et les `?v=` de `index.html`) à chaque mise à jour** |
| `sorties/index.html`, `sorties/style.css`, `sorties/manifest.webmanifest`, `sorties/icons/` | Page, mise en forme, installation, icônes |

---

# Simulateur de prêt — N&N Investissement

Simulateur de prêt simple pour N&N Investissement, filiale de N&N Groupe.
Les montants sont exprimés en francs CFA (FCFA), arrondis à l'unité.

## Fonctionnalités

- Prêt de courte durée, remboursé en une seule fois à l'échéance
- Taux de **1 % par jour**, à partir de la grille de base 10 j = 10 %, 20 j = 20 %, 30 j = 30 %.
  Toute durée de 1 à 30 jours est possible (12 j = 12 %, 15 j = 15 %, 25 j = 25 %, 28 j = 28 %…)
- Saisie du montant et de la durée (champ + curseur), raccourcis 10 / 20 / 30 jours, date du prêt
- Calcul instantané des intérêts, du montant total à rembourser et de la date d'échéance
- Tableau comparatif avec les durées de référence et la durée choisie

Calcul : `intérêts = montant × taux`, `total = montant + intérêts` (taux appliqué une seule fois,
pas d'intérêts composés). Le taux journalier et les durées autorisées se modifient dans `loan.js` (`DAILY_RATE`, `MIN_DAYS`, `MAX_DAYS`).

## Utilisation

Aucune installation : ouvrir `index.html` dans un navigateur.
Le site est statique et peut être publié tel quel (GitHub Pages, serveur web, etc.).

## Tests

```bash
node --test
```

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Page du simulateur |
| `style.css` | Mise en forme |
| `loan.js` | Calculs (fonctions pures, testables) |
| `app.js` | Interface et interactions |
| `assets/` | Logo N&N Groupe et icônes (onglet, écran d'accueil) |
| `manifest.webmanifest` | Nom et icônes pour l'ajout à l'écran d'accueil |
| `test/loan.test.js` | Tests des calculs |
| `suivi/` | Application N&N Suivi (voir plus haut) |
| `test/suivi.test.js` | Tests de N&N Suivi |
| `sorties/` | Application Nos sorties (voir plus haut) |
| `test/sorties.test.js` | Tests de Nos sorties |

> Simulation indicative, sans valeur contractuelle.
