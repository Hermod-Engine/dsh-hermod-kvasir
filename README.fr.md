<p align="center"><img src="https://raw.githubusercontent.com/Hermod-Engine/.github/main/docs/portal/assets/hermod.jpeg" alt="Hermod logo" width="96" height="96"></p>

# dsh-hermod-kvasir

[English](README.md) · [中文](README.zh.md) · [Français](README.fr.md) · [Docs portal](https://hermod-engine.github.io/.github/)

> Préversion : Hermod 0.1.0 est publié sur npm (`dsh-hermod@0.1.0` et sept paquets de plugins) ; la bêta peut toujours s'installer à partir d'archives locales.

Plugin de reflux de débogage et de distillation de connaissances de Hermod. Il écoute les événements de canevas et les événements d'échec des exécuteurs, les compresse en triplets de niveau B « symptôme → cause racine → contre-mesure » et les persiste, pour que la porte de promotion B → P → A de Mimir les consomme.

## Architecture

[![Flux de reflux et de traces de niveau B Kvasir](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-kvasir/main/docs/diagrams/reflux-flow.fr.svg)](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-kvasir/main/docs/diagrams/reflux-flow.fr.svg)

*Les événements canevas et exécuteurs sont compressés en traces de niveau B ; promotion et recommandations restent dans Mimir.*

## État actuel (Jalon 9-P7 / régression des traces de clarification)

- Écoute `hermod/canvas-event` (Heimdall, toutes les actions)
- Écoute `hermod/executor-result` (Thor / Magni)
- N'enregistre que les **échecs** des exécuteurs ; tous les événements de canevas sont enregistrés
- Les enregistrements de niveau B sont écrits en JSONL et conservés dans un ring mémoire borné
- L'outil `kvasir_recent_traces` lit les traces récentes
- Corrections de canevas et traces de clarification : les enregistrements `decision-resolved` conservent `nodeId` / `field` / l'`optionId` choisi ou le texte libre, et écrivent la preuve `resolved:<field>=<choice>` ; pour `advance` sans décision en attente mais avec des points de risque, le point de risque de plus haute gravité génère la cause racine ; `revised` / `module-assigned` / `module-removed` / `hotspot-marked` ont chacun une contre-mesure déterministe

## Structure d'enregistrement

```json
{
  "id": "kv_...",
  "at": "2026-12-03T00:00:00.000Z",
  "tier": "B",
  "source": "canvas | executor",
  "symptom": "thor/thor_export_step failed: KICAD_MISSING.",
  "rootCause": "kicad-cli not found.",
  "countermeasure": "Install KiCad (kicad-cli) or use a non-KiCad fallback, then retry.",
  "evidence": ["KICAD_MISSING: kicad-cli not found.", "kicad_cli: missing"],
  "refs": { "executor": "thor", "tool": "thor_export_step", "library_version": "..." }
}
```

Les événements de canevas portent `canvasId`, `action`, `stage` et `state`, et extraient des preuves des nœuds de décision/points de risque ; `decision-resolved` écrit en plus `nodeId`, `field` et l'`optionId`/`freeText` choisi ; lorsque le nœud de décision porte une recommandation Mimir, `recommendedOptionId` et `recommendationTier` sont également écrits, afin que `mimir_recommendation_stats` de Mimir calcule les taux d'adoption/divergence (les autres traces ne sont pas affectées). `decision-resolved` est mappé par `deriveTarget` de Mimir vers la cible de recherche `CANVAS_DECISION_RESOLVED`. Les `debug-reported` / `debug-confirmed` d'une session de débogage écrivent `caseId`, `field: debug.confirmed` et `candidateCardIds` ; `debug-confirmed` n'est enregistré que lorsque la session entre pour la première fois dans `confirmed`, pour que Mimir le mappe vers `CANVAS_DEBUG_CONFIRMED`. Les échecs d'exécuteur sont mappés à des contre-mesures exécutables selon le code d'erreur (par exemple `MISSING_MPN`, `OUT_OF_ENCLOSURE`, `KICAD_MISSING`, `DRC_ERROR`, `STRESS_LIMIT_EXCEEDED`, `THERMAL_LIMIT_EXCEEDED`, `PIO_MISSING`, `FIRMWARE_BUILD_FAILED`, `BUILD_TIMEOUT`).

## Contrat d'événements

```ts
// Heimdall
interface HermodCanvasEvent {
  at: string
  action:
    | 'advance'
    | 'decision-resolved'
    | 'accepted'
    | 'rejected'
    | 'opened'
    | 'revised'
    | 'module-assigned'
    | 'module-removed'
    | 'hotspot-marked'
    | 'debug-reported'
    | 'debug-confirmed'
  summary: string
  canvas: CanvasSnapshot
}

// Thor / Magni
interface ExecutorResultEvent {
  at: string
  executor: string
  tool: string
  passed: boolean
  library_version: string
  errors: { code: string; message: string; refDes?: string }[]
  evidence: { kind: string; detail: string }[]
  details: Record<string, JsonValue>
}
```

La charge utile des événements est du JSON pur ; Kvasir n'importe pas le code source des autres dépôts.

## Configuration

| Champ | Valeur par défaut | Description |
|---|---|---|
| `tracePath` | `$DSH_HOME/kvasir-traces.jsonl` (à défaut `.hermod/kvasir-traces.jsonl`) | Fichier de traces JSONL |
| `maxRecords` | `500` | Limite du ring mémoire |
| `recordPassingResults` | `false` | Enregistrer aussi les résultats d'exécuteur réussis |

## Outils

`kvasir_recent_traces({ limit? })` renvoie les enregistrements de niveau B les plus récents (20 par défaut), avec `tracePath` et les `records` structurés.

## Discipline

- Ne modifie pas l'état du canevas Heimdall ; il observe et enregistre uniquement.
- Les connaissances de niveau B ne doivent pas être utilisées directement par Mimir comme base de recommandation ; elles doivent passer par la porte de promotion B → P → A de Mimir (`mimir_promotion_candidates` / `mimir_promote_candidates` / `mimir_review_promotion`), et le niveau P n'est pas non plus recommandable.
- Un échec d'écriture de fichier ne fait qu'avertir, sans bloquer le pipeline d'outils.

## Développement

```sh
cd dsh-hermod-kvasir
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

Couverture des tests : compression d'événements de canevas, compression d'échecs d'exécuteur, repli sur code d'erreur inconnu, écoute d'événements, persistance JSONL, limite des enregistrements récents.

## Suite

- Mimir dispose déjà de la recherche en lecture seule (`mimir_search_traces`, avec filtres structurés stage / field / code / executor / tool) et de la porte de promotion B → P → A ; Kvasir ne produit que des triplets de niveau B de haute qualité — la classification, la promotion et la revue n'ont pas lieu dans ce dépôt ;
- Kvasir pourra ultérieurement ajouter une interface de recherche locale par canvasId ;
- Intégrer les événements de session DSH pour la persistance inter-sessions.
