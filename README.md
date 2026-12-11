# Simulateur de prêt — N&N Investissement

Simulateur de prêt simple pour N&N Investissement, filiale du groupe N&N.

## Fonctionnalités

- Saisie du montant, du taux annuel, de la durée et du taux d'assurance (champs + curseurs)
- Calcul instantané de la mensualité (crédit + assurance)
- Coût des intérêts, coût de l'assurance, coût total du crédit et montant total remboursé
- Répartition visuelle capital / intérêts / assurance
- Tableau d'amortissement annuel ou mensuel, exportable en CSV (compatible Excel)

Calcul : prêt amortissable à mensualités constantes,
`M = C × r / (1 − (1 + r)^−n)` avec `r` le taux mensuel et `n` le nombre de mois.
L'assurance est calculée sur le capital initial.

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
| `test/loan.test.js` | Tests des calculs |

> Simulation indicative, sans valeur contractuelle.
