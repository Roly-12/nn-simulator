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

> Simulation indicative, sans valeur contractuelle.
