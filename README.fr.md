<p align="center"><img src="https://raw.githubusercontent.com/Hermod-Engine/.github/main/docs/portal/assets/hermod.jpeg" alt="Hermod logo" width="96" height="96"></p>

# dsh-hermod-kvasir — traces locales Hermod

[English](README.md) · [中文](README.zh.md) · [Français](README.fr.md) · [Portail documentaire](https://hermod-engine.github.io/.github/)

> Préversion : `dsh-hermod@0.1.0` est publié sur npm au sein du bundle Hermod.

Kvasir écoute ce qui se passe sur les canevas et dans les exécuteurs, et écrit des traces locales compactes. Ces traces rendent les décisions auditables et fournissent à Mimir la matière première d'une promotion revue par un humain — elles n'alimentent jamais directement les recommandations.

## Ce qu'il fait pour vous

- **Consigne décisions et résultats.** Une réponse de décision conserve nœud, champ, option choisie et preuve (`resolved:<field>=<choice>`), ainsi que l'option recommandée et son niveau lorsqu'une recommandation était affichée — base des métriques d'adoption.
- **Capture points de contrôle, débogage et améliorations.** Avancées de canevas, points de risque, révisions de proposition, changements de modules, rapports/confirmations de débogage et décisions d'amélioration appliquées sont compressés en enregistrements « symptôme → cause racine → contre-mesure » référençant carte et champ.
- **Capture les résultats d'exécuteurs.** Les résultats Thor, Magni et Brokkr (`hermod/executor-result`) sont consignés en cas d'échec (les succès seulement si configuré), avec outil, exécuteur, codes d'erreur et résumé de preuves.
- **Tout reste de niveau B.** Les enregistrements sont stockés localement en JSONL et marqués B ; Mimir les expose en lecture seule et exige la porte déterministe B → P puis une revue humaine avant de devenir A.
- **Ne bloque jamais le parcours.** Si l'écriture d'une trace échoue, Kvasir avertit et laisse l'opération continuer.

## Architecture en un coup d'œil

[![Flux de reflux Kvasir](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-kvasir/main/docs/diagrams/reflux-flow.fr.svg)](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-kvasir/main/docs/diagrams/reflux-flow.fr.svg)

*Événements de canevas et résultats d'exécuteurs compressés en traces locales de niveau B, lues en lecture seule par Mimir pour recherche et promotion.*

## Contenu enregistré

| Événement | Contenu de la trace |
| --- | --- |
| Décision répondue (`decision-resolved`) | `nodeId`, `field`, `optionId`, preuve résolue, option/niveau recommandé si présent |
| Avancée/point de contrôle | Résultat de porte, point de risque le plus grave comme cause racine, contre-mesure déterministe |
| Point de risque marqué | Gravité, champ, raison |
| Proposition révisée / module assigné ou retiré | Résumé du changement et modules concernés |
| Débogage rapporté/confirmé | `caseId`, cartes candidates, `field: debug.confirmed` si confirmé |
| Résultat d'exécuteur | Exécuteur, outil, passed, erreurs et résumé de preuves |
| Amélioration appliquée/différée | Proposition, carte, type et résultat |

## Outils

- `kvasir_recent_traces({ limit? })` renvoie les derniers enregistrements B (20 par défaut) avec le chemin du fichier et les enregistrements structurés.

## Configuration

| Champ | Défaut | Description |
| --- | --- | --- |
| `tracePath` | `$DSH_HOME/kvasir-traces.jsonl` (repli `.hermod/kvasir-traces.jsonl`) | Fichier JSONL |
| `maxRecords` | `500` | Limite de l'anneau en mémoire |
| `recordPassingResults` | `false` | Enregistrer aussi les résultats d'exécuteur réussis |

## Limites

- Kvasir observe et enregistre seulement ; il ne modifie jamais l'état du canevas ni n'approuve de connaissances.
- Tous les enregistrements sont de niveau B et exclus des recommandations jusqu'à promotion et approbation.
- Les fichiers restent locaux sous `$DSH_HOME` ; vérifiez les chemins avant de partager un paquet de diagnostic.

## Développement

```sh
cd dsh-hermod-kvasir
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

Voir [État et limites](https://github.com/Hermod-Engine/.github/blob/main/docs/status.fr.md) et le [portail documentaire](https://hermod-engine.github.io/.github/).
