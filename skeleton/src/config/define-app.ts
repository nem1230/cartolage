import { assertLngLat } from '../area/index';
import { clusterOptionIssues } from '../layers/points';
import { panelLayoutIssues } from './panel-layout';
import { ConfigError, type AppConfig } from './types';

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function findDuplicates(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) dup.add(id);
    seen.add(id);
  }
  return [...dup];
}

/** Throws ConfigError listing every issue found. */
export function validateConfig<F>(config: AppConfig<F>): void {
  const issues: string[] = [];
  const c = config as unknown as Record<string, unknown>;

  if (!isNonEmptyString(c.id)) issues.push('Missing required field: id');
  if (!isNonEmptyString(c.title)) issues.push('Missing required field: title');
  if (c.initialArea === undefined || c.initialArea === null) {
    issues.push('Missing required field: initialArea');
  }
  if (!Array.isArray(c.adapters)) issues.push('Missing required field: adapters');
  if (!Array.isArray(c.layers)) issues.push('Missing required field: layers');
  if (c.scoring === undefined || c.scoring === null) {
    issues.push('Missing required field: scoring');
  }
  if (typeof c.getItemId !== 'function') issues.push('Missing required field: getItemId');
  if (typeof c.toItem !== 'function') issues.push('Missing required field: toItem');
  const coll = c.collection as { bucketLabels?: unknown } | undefined | null;
  if (coll === undefined || coll === null || !Array.isArray(coll.bucketLabels)) {
    issues.push('Missing required field: collection.bucketLabels');
  }
  if (!isNonEmptyString(c.demoBannerText)) issues.push('Missing required field: demoBannerText');

  if (c.initialCenter === undefined || c.initialCenter === null) {
    issues.push('Missing required field: initialCenter');
  } else if (!Array.isArray(c.initialCenter) || c.initialCenter.length !== 2) {
    issues.push('Invalid initialCenter: expected [lng, lat]');
  } else {
    try {
      assertLngLat(c.initialCenter as number[]);
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      issues.push(`Invalid initialCenter: ${reason}`);
    }
  }

  if (Array.isArray(c.adapters)) {
    const adapterIds = (config.adapters ?? []).map((a) => a.id);
    for (const id of findDuplicates(adapterIds)) {
      issues.push(`Duplicate adapter id: "${id}"`);
    }
    if (Array.isArray(c.layers)) {
      const known = new Set(adapterIds);
      for (const layer of config.layers) {
        if (!known.has(layer.source)) {
          issues.push(
            `Layer "${layer.id}" references source "${layer.source}" which matches no adapter id`,
          );
        }
      }
    }
  }
  if (Array.isArray(c.layers)) {
    for (const id of findDuplicates(config.layers.map((l) => l.id))) {
      issues.push(`Duplicate layer id: "${id}"`);
    }
    for (const layer of config.layers) {
      issues.push(...clusterOptionIssues(layer.id, layer.cluster));
    }
  }

  issues.push(...panelLayoutIssues(c));

  if (issues.length > 0) throw new ConfigError(issues);
}

/** Validates the config and returns the same object. */
export function defineApp<F>(config: AppConfig<F>): AppConfig<F> {
  validateConfig(config);
  return config;
}
