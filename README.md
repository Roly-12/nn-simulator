# Simulateur de prêt — N&N Investissement

Simulateur de prêt simple pour N&N Investissement, filiale de N&N Groupe.
Les montants sont exprimés en francs CFA (FCFA), arrondis à l'unité.

## Fonctionnalités

- Prêt de courte durée, remboursé en une seule fois à l'échéance
- Grille de taux fixes selon la durée :

  | Durée | Taux |
  |---|---|
  | 10 jours | 10 % |
  | 20 jours | 20 % |
  | 30 jours | 30 % |

- Saisie du montant (champ + curseur), choix de la durée et de la date du prêt
- Calcul instantané des intérêts, du montant total à rembourser et de la date d'échéance
- Tableau comparatif des trois durées

Calcul : `intérêts = montant × taux`, `total = montant + intérêts` (taux appliqué une seule fois,
pas d'intérêts composés). La grille des taux se modifie dans `loan.js` (constante `RATES`).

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
| `assets/` | Logo N&N Groupe (emblème et version complète) |
| `test/loan.test.js` | Tests des calculs |

> Simulation indicative, sans valeur contractuelle.
