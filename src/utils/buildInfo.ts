export interface BuildInfo {
  version: string;
  buildNumber: string;
  commitSha: string;
  builtAt: string;
}

export interface BuildLabels {
  bannerBadge: string;
  startScreenLabel: string;
  tooltip: string;
}

export function formatBuildTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatBuildLabels(info: BuildInfo): BuildLabels {
  const v = info.version.startsWith('v') ? info.version : `v${info.version}`;
  const isLocal = !info.buildNumber || info.buildNumber === 'local';
  const shortBuild = isLocal ? 'local' : `#${info.buildNumber}`;
  const fullBuild = isLocal ? 'Local build' : `Build #${info.buildNumber}`;
  const ts = formatBuildTimestamp(info.builtAt);

  return {
    bannerBadge: `${v} · ${shortBuild}`,
    startScreenLabel: `${v} · ${fullBuild} · ${info.commitSha} · ${ts}`,
    tooltip: `${v} (${fullBuild}, commit ${info.commitSha}, built ${ts})`,
  };
}

export const BUILD_INFO: BuildInfo = {
  version: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.1.0',
  buildNumber: typeof __BUILD_NUMBER__ !== 'undefined' ? __BUILD_NUMBER__ : 'local',
  commitSha: typeof __COMMIT_SHA__ !== 'undefined' ? __COMMIT_SHA__ : 'dev',
  builtAt: typeof __BUILD_TIME__ !== 'undefined' ? __BUILD_TIME__ : new Date().toISOString(),
};

export const BUILD_LABELS: BuildLabels = formatBuildLabels(BUILD_INFO);
