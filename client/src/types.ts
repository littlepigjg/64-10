export type RegistryType = 'npm' | 'pypi';
export type PackageSource = 'cache' | 'private' | 'upstream';

export interface PackageVersion {
  version: string;
  size: number;
  filePath: string;
  sha1?: string;
  publishedAt: number;
  downloadCount: number;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

export interface DependencyConflict {
  dependencyName: string;
  packages: Array<{
    packageName: string;
    packageVersion: string;
    requiredRange: string;
    dependencyType: 'dependencies' | 'devDependencies' | 'peerDependencies';
  }>;
  suggestedResolution: {
    type: 'upgrade' | 'downgrade' | 'align';
    targetVersion: string;
    packagesToUpdate: string[];
    description: string;
  } | null;
  severity: 'warning' | 'error';
}

export interface ConflictCheckResult {
  hasConflicts: boolean;
  conflicts: DependencyConflict[];
  summary: {
    totalConflicts: number;
    errorCount: number;
    warningCount: number;
    affectedPackages: string[];
  };
}

export interface PackageInfo {
  name: string;
  registry: RegistryType;
  source: PackageSource;
  versions: PackageVersion[];
  latestVersion: string;
  description?: string;
  author?: string;
  license?: string;
  scope?: string;
  createdAt: number;
  updatedAt: number;
  totalSize: number;
  downloadCount: number;
}

export interface PackageListResponse {
  packages: PackageInfo[];
  total: number;
}

export interface CacheStats {
  totalPackages: number;
  totalVersions: number;
  totalSize: number;
  npmPackages: number;
  pypiPackages: number;
  privatePackages: number;
  cachePackages: number;
  maxSize: number;
  usagePercent: number;
}

export interface StorageTrend {
  date: string;
  size: number;
  packages: number;
}

export interface CachePolicy {
  maxSizeGB: number;
  maxAgeDays: number;
  autoClean: boolean;
}

export interface HealthInfo {
  status: string;
  timestamp: number;
  version: string;
  config: {
    storageDir: string;
    port: number;
    npmUpstream: string;
    pypiUpstream: string;
    privateScopes: string[];
  };
}
