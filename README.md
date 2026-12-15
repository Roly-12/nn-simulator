# Applications N&N Groupe

Ce dépôt contient deux applications web indépendantes, qui partagent le logo et les icônes de `assets/` :

| Application | Adresse | Rôle |
|---|---|---|
| Simulateur de prêt N&N Investissement | `index.html` (racine) | Calcul d'un prêt de courte durée |
| **NN Suivi** | `suivi/index.html` | Suivi des dépenses, épargne et investissements réguliers |

---

# NN Suivi

Application de suivi budgétaire, en français et en FCFA, utilisable sur téléphone (ajout à l'écran d'accueil) et ordinateur.

- **Jusqu'à 5 comptes** (pour vous et les personnes dont vous gérez le budget), chacun avec ses propres données ; changement de compte en haut de l'écran
- **Dépenses et revenus** par catégorie, avec date et note ; liste par mois ; export Excel (CSV)
- **Budgets mensuels** par catégorie, avec alerte à 80 % et en cas de dépassement
- **Épargne par objectifs** (fonds d'urgence, rentrée, terrain, tontine…) : progression, montant à épargner chaque mois pour tenir la date limite, versements et retraits
- **Investissements réguliers** à date fixe (chaque semaine, 2 semaines, mois, trimestre, semestre, année) : prochaines échéances, retards signalés, bouton « Fait », historique, projection de la valeur, et **rappels dans l'agenda** du téléphone (fichier .ics)
- **Tableau de bord** du mois : reste disponible, taux d'épargne, dépenses par catégorie, prochains versements, objectifs
- **Conseils personnalisés** (règle 50/30/20, épargne de précaution, budgets dépassés, hausses de dépenses, versements en retard) et **astuces**
- **Sauvegarde / restauration** dans un fichier ; les données restent sur l'appareil (stockage du navigateur), rien n'est envoyé sur internet

Fichiers : `suivi/core.js` (calculs, fonctions pures testées dans `test/suivi.test.js`), `suivi/app.js` (interface),
`suivi/index.html`, `suivi/style.css`, `suivi/manifest.webmanifest`.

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
| `suivi/` | Application NN Suivi (voir plus haut) |
| `test/suivi.test.js` | Tests de NN Suivi |

> Simulation indicative, sans valeur contractuelle.
