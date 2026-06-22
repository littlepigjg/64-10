import semver from 'semver';
import { getMetadataIndex } from '../metadata';
import type { DependencyConflict, ConflictCheckResult } from '../../types';

interface PackageDependencies {
  packageName: string;
  packageVersion: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

type DepType = 'dependencies' | 'devDependencies' | 'peerDependencies';

export class DependencyConflictDetector {
  checkConflictsForNewPackage(
    newPackage: PackageDependencies,
    includeDevDependencies: boolean = false
  ): ConflictCheckResult {
    const allPackages = this.getAllPackagesWithDependencies();
    const existingPackages = allPackages.filter(
      (p) => !(p.packageName === newPackage.packageName && p.packageVersion === newPackage.packageVersion)
    );
    existingPackages.push(newPackage);

    return this.analyzeConflicts(existingPackages, includeDevDependencies);
  }

  checkAllConflicts(includeDevDependencies: boolean = false): ConflictCheckResult {
    const allPackages = this.getAllPackagesWithDependencies();
    return this.analyzeConflicts(allPackages, includeDevDependencies);
  }

  private getAllPackagesWithDependencies(): PackageDependencies[] {
    const metadata = getMetadataIndex();
    return metadata.getAllPrivatePackageDependencies();
  }

  private analyzeConflicts(
    packages: PackageDependencies[],
    includeDevDependencies: boolean
  ): ConflictCheckResult {
    const dependencyMap = new Map<string, Array<{
      packageName: string;
      packageVersion: string;
      requiredRange: string;
      dependencyType: DepType;
    }>>();

    const depTypes: DepType[] = includeDevDependencies
      ? ['dependencies', 'devDependencies', 'peerDependencies']
      : ['dependencies', 'peerDependencies'];

    for (const pkg of packages) {
      for (const depType of depTypes) {
        const deps = pkg[depType];
        if (!deps) continue;

        for (const [depName, depRange] of Object.entries(deps)) {
          const cleanRange = this.normalizeVersionRange(depRange);
          if (!cleanRange) continue;

          if (!dependencyMap.has(depName)) {
            dependencyMap.set(depName, []);
          }
          dependencyMap.get(depName)!.push({
            packageName: pkg.packageName,
            packageVersion: pkg.packageVersion,
            requiredRange: cleanRange,
            dependencyType: depType,
          });
        }
      }
    }

    const conflicts: DependencyConflict[] = [];

    for (const [depName, entries] of dependencyMap) {
      if (entries.length < 2) continue;

      const conflict = this.detectConflictForDependency(depName, entries);
      if (conflict) {
        conflicts.push(conflict);
      }
    }

    const affectedPackages = new Set<string>();
    for (const conflict of conflicts) {
      for (const pkg of conflict.packages) {
        affectedPackages.add(`${pkg.packageName}@${pkg.packageVersion}`);
      }
    }

    const errorCount = conflicts.filter((c) => c.severity === 'error').length;
    const warningCount = conflicts.filter((c) => c.severity === 'warning').length;

    return {
      hasConflicts: conflicts.length > 0,
      conflicts,
      summary: {
        totalConflicts: conflicts.length,
        errorCount,
        warningCount,
        affectedPackages: Array.from(affectedPackages),
      },
    };
  }

  private detectConflictForDependency(
    dependencyName: string,
    entries: Array<{
      packageName: string;
      packageVersion: string;
      requiredRange: string;
      dependencyType: DepType;
    }>
  ): DependencyConflict | null {
    const validRanges = entries.filter((e) => {
      try {
        return semver.validRange(e.requiredRange) !== null;
      } catch {
        return false;
      }
    });

    if (validRanges.length < 2) return null;

    const intersection = this.findRangeIntersection(validRanges.map((e) => e.requiredRange));
    const hasPeerDependency = validRanges.some((e) => e.dependencyType === 'peerDependencies');

    if (!intersection) {
      const hasError = hasPeerDependency || validRanges.some((e) => e.dependencyType === 'dependencies');
      return {
        dependencyName,
        packages: validRanges,
        suggestedResolution: this.generateResolution(dependencyName, validRanges),
        severity: hasError ? 'error' : 'warning',
      };
    }

    const rangesAreCompatible = validRanges.every((e) => {
      try {
        return semver.subset(intersection, e.requiredRange);
      } catch {
        return false;
      }
    });

    if (!rangesAreCompatible) {
      const hasError = hasPeerDependency || validRanges.some((e) => e.dependencyType === 'dependencies');
      return {
        dependencyName,
        packages: validRanges,
        suggestedResolution: this.generateResolution(dependencyName, validRanges),
        severity: hasError ? 'error' : 'warning',
      };
    }

    const allExactVersions = validRanges.every((e) => semver.valid(e.requiredRange.replace(/^[\^~]/, '')));
    const versions = [...new Set(validRanges.map((e) => e.requiredRange.replace(/^[\^~]/, '')))];
    if (allExactVersions && versions.length > 1) {
      return {
        dependencyName,
        packages: validRanges,
        suggestedResolution: this.generateResolution(dependencyName, validRanges),
        severity: 'warning',
      };
    }

    return null;
  }

  private findRangeIntersection(ranges: string[]): string | null {
    try {
      let current = ranges[0];
      for (let i = 1; i < ranges.length; i++) {
        const intersected = this.intersectRanges(current, ranges[i]);
        if (!intersected) return null;
        current = intersected;
      }
      return current;
    } catch {
      return null;
    }
  }

  private intersectRanges(range1: string, range2: string): string | null {
    try {
      const coerced1 = semver.coerce(range1);
      const coerced2 = semver.coerce(range2);

      if (coerced1 && coerced2) {
        const min1 = this.getMinVersion(range1);
        const max1 = this.getMaxVersion(range1);
        const min2 = this.getMinVersion(range2);
        const max2 = this.getMaxVersion(range2);

        const minIntersect = semver.gt(min1, min2) ? min1 : min2;
        const maxIntersect = semver.lt(max1, max2) ? max1 : max2;

        if (semver.lte(minIntersect, maxIntersect)) {
          if (minIntersect === maxIntersect) {
            return minIntersect;
          }
          return `>=${minIntersect} <=${maxIntersect}`;
        }
      }

      return null;
    } catch {
      return null;
    }
  }

  private getMinVersion(range: string): string {
    try {
      const cleaned = range.replace(/[<>=\s]/g, '').split(' - ')[0];
      const coerced = semver.coerce(cleaned);
      if (coerced) return coerced.version;

      if (range.startsWith('^')) {
        const base = range.substring(1);
        const coercedBase = semver.coerce(base);
        if (coercedBase) return coercedBase.version;
      }
      if (range.startsWith('~')) {
        const base = range.substring(1);
        const coercedBase = semver.coerce(base);
        if (coercedBase) return coercedBase.version;
      }

      const match = range.match(/(\d+\.\d+\.\d+)/);
      if (match) return match[1];

      return '0.0.0';
    } catch {
      return '0.0.0';
    }
  }

  private getMaxVersion(range: string): string {
    try {
      if (range.startsWith('^')) {
        const base = range.substring(1);
        const coerced = semver.coerce(base);
        if (coerced) {
          if (coerced.major > 0) {
            return `${coerced.major}.9999.9999`;
          } else if (coerced.minor > 0) {
            return `${coerced.major}.${coerced.minor}.9999`;
          } else {
            return `${coerced.major}.${coerced.minor}.${coerced.patch}`;
          }
        }
      }
      if (range.startsWith('~')) {
        const base = range.substring(1);
        const coerced = semver.coerce(base);
        if (coerced) {
          return `${coerced.major}.${coerced.minor}.9999`;
        }
      }

      const lessThanMatch = range.match(/<\s*(\d+\.\d+\.\d+)/);
      if (lessThanMatch) {
        const ver = semver.coerce(lessThanMatch[1]);
        if (ver) {
          return `${ver.major}.${ver.minor}.${ver.patch - 1 > 0 ? ver.patch - 1 : 0}`;
        }
      }

      const lteMatch = range.match(/<=\s*(\d+\.\d+\.\d+)/);
      if (lteMatch) {
        const ver = semver.coerce(lteMatch[1]);
        if (ver) return ver.version;
      }

      const exactMatch = range.match(/^(\d+\.\d+\.\d+)$/);
      if (exactMatch) {
        return exactMatch[1];
      }

      return '9999.9999.9999';
    } catch {
      return '9999.9999.9999';
    }
  }

  private generateResolution(
    dependencyName: string,
    entries: Array<{
      packageName: string;
      packageVersion: string;
      requiredRange: string;
      dependencyType: DepType;
    }>
  ): DependencyConflict['suggestedResolution'] {
    if (entries.length < 2) return null;

    try {
      const versions = entries.map((e) => {
        const coerced = semver.coerce(e.requiredRange.replace(/^[\^~]/, ''));
        return {
          entry: e,
          version: coerced ? coerced.version : '0.0.0',
          originalRange: e.requiredRange,
        };
      });

      const sorted = [...versions].sort((a, b) => semver.rcompare(a.version, b.version));
      const highestVersion = sorted[0].version;
      const lowestVersion = sorted[sorted.length - 1].version;

      const canUpgradeAll = versions.every((v) => {
        try {
          return semver.satisfies(highestVersion, v.originalRange);
        } catch {
          return false;
        }
      });

      if (canUpgradeAll) {
        const packagesToUpdate = versions
          .filter((v) => !semver.satisfies(v.version, `^${highestVersion}`))
          .map((v) => `${v.entry.packageName}@${v.entry.packageVersion}`);

        return {
          type: 'upgrade',
          targetVersion: highestVersion,
          packagesToUpdate: packagesToUpdate.length > 0 ? packagesToUpdate : [sorted[sorted.length - 1].entry.packageName + '@' + sorted[sorted.length - 1].entry.packageVersion],
          description: `所有包都可以升级使用 ${dependencyName}@${highestVersion}，这是最高的兼容版本`,
        };
      }

      const canDowngradeAll = versions.every((v) => {
        try {
          return semver.satisfies(lowestVersion, v.originalRange);
        } catch {
          return false;
        }
      });

      if (canDowngradeAll) {
        const packagesToUpdate = versions
          .filter((v) => semver.gt(v.version, lowestVersion))
          .map((v) => `${v.entry.packageName}@${v.entry.packageVersion}`);

        return {
          type: 'downgrade',
          targetVersion: lowestVersion,
          packagesToUpdate,
          description: `所有包都可以降级使用 ${dependencyName}@${lowestVersion}，这是最低的兼容版本`,
        };
      }

      const packagesToUpdate = sorted.slice(1).map((v) => `${v.entry.packageName}@${v.entry.packageVersion}`);
      return {
        type: 'align',
        targetVersion: highestVersion,
        packagesToUpdate,
        description: `建议将 ${dependencyName} 统一到版本 ${highestVersion}，需要更新以下包的依赖范围`,
      };
    } catch {
      return {
        type: 'align',
        targetVersion: entries[0].requiredRange,
        packagesToUpdate: entries.slice(1).map((e) => `${e.packageName}@${e.packageVersion}`),
        description: `请检查 ${dependencyName} 的版本要求，尝试统一到同一个版本范围`,
      };
    }
  }

  private normalizeVersionRange(range: string): string | null {
    if (!range || typeof range !== 'string') return null;

    const trimmed = range.trim();

    if (trimmed === '*' || trimmed === 'latest' || trimmed === 'x' || trimmed === 'X') {
      return '*';
    }

    if (trimmed.startsWith('git+') || trimmed.startsWith('http') || trimmed.startsWith('file:')) {
      return null;
    }

    if (/^workspace:/.test(trimmed)) {
      return null;
    }

    try {
      const valid = semver.validRange(trimmed);
      if (valid) return trimmed;
    } catch {
      // fall through
    }

    const coerced = semver.coerce(trimmed);
    if (coerced) {
      return coerced.version;
    }

    return null;
  }
}

let detectorInstance: DependencyConflictDetector | null = null;

export function getDependencyConflictDetector(): DependencyConflictDetector {
  if (!detectorInstance) {
    detectorInstance = new DependencyConflictDetector();
  }
  return detectorInstance;
}
