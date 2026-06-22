import { useEffect, useState } from 'react';
import { api } from '../api';
import type { DependencyConflict, ConflictCheckResult } from '../types';
import { AlertTriangle, AlertCircle, CheckCircle, RefreshCw, ChevronDown, ChevronUp, ArrowUpCircle, ArrowDownCircle, GitMerge, Package } from 'lucide-react';

export default function Conflicts() {
  const [result, setResult] = useState<ConflictCheckResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [includeDev, setIncludeDev] = useState(false);
  const [expandedConflicts, setExpandedConflicts] = useState<Set<string>>(new Set());
  const [checking, setChecking] = useState(false);
  const [formData, setFormData] = useState({
    packageName: '',
    packageVersion: '',
    dependencies: '',
    devDependencies: '',
    peerDependencies: '',
  });
  const [checkResult, setCheckResult] = useState<ConflictCheckResult | null>(null);

  useEffect(() => {
    loadConflicts();
  }, [includeDev]);

  async function loadConflicts() {
    setLoading(true);
    try {
      const data = await api.getConflicts(includeDev);
      setResult(data);
    } catch (err) {
      console.error('Failed to load conflicts:', err);
    } finally {
      setLoading(false);
    }
  }

  async function handleCheck(e: React.FormEvent) {
    e.preventDefault();
    if (!formData.packageName || !formData.packageVersion) {
      return;
    }

    setChecking(true);
    setCheckResult(null);

    try {
      const parseDeps = (str: string): Record<string, string> | undefined => {
        if (!str.trim()) return undefined;
        try {
          const lines = str.trim().split('\n').filter((l) => l.trim());
          const deps: Record<string, string> = {};
          for (const line of lines) {
            const [name, version] = line.split(/[:\s]+/).filter((s) => s.trim());
            if (name && version) {
              deps[name] = version;
            }
          }
          return Object.keys(deps).length > 0 ? deps : undefined;
        } catch {
          return undefined;
        }
      };

      const result = await api.checkConflicts({
        packageName: formData.packageName,
        packageVersion: formData.packageVersion,
        dependencies: parseDeps(formData.dependencies),
        devDependencies: parseDeps(formData.devDependencies),
        peerDependencies: parseDeps(formData.peerDependencies),
        includeDev: true,
      });
      setCheckResult(result);
    } catch (err) {
      console.error('Failed to check conflicts:', err);
    } finally {
      setChecking(false);
    }
  }

  function toggleConflict(depName: string) {
    const next = new Set(expandedConflicts);
    if (next.has(depName)) {
      next.delete(depName);
    } else {
      next.add(depName);
    }
    setExpandedConflicts(next);
  }

  function getSeverityIcon(severity: 'warning' | 'error') {
    return severity === 'error' ? (
      <AlertCircle className="text-red-500" size={20} />
    ) : (
      <AlertTriangle className="text-amber-500" size={20} />
    );
  }

  function getResolutionIcon(type: 'upgrade' | 'downgrade' | 'align') {
    switch (type) {
      case 'upgrade':
        return <ArrowUpCircle className="text-green-500" size={16} />;
      case 'downgrade':
        return <ArrowDownCircle className="text-orange-500" size={16} />;
      case 'align':
        return <GitMerge className="text-blue-500" size={16} />;
    }
  }

  function getDepTypeLabel(type: string) {
    switch (type) {
      case 'dependencies':
        return '生产依赖';
      case 'devDependencies':
        return '开发依赖';
      case 'peerDependencies':
        return '对等依赖';
      default:
        return type;
    }
  }

  function renderConflictCard(conflict: DependencyConflict, isCheckResult: boolean = false) {
    const isExpanded = expandedConflicts.has(`${isCheckResult ? 'check-' : ''}${conflict.dependencyName}`);

    return (
      <div
        key={`${isCheckResult ? 'check-' : ''}${conflict.dependencyName}`}
        className={`rounded-xl border ${
          conflict.severity === 'error'
            ? 'border-red-200 bg-red-50/50'
            : 'border-amber-200 bg-amber-50/50'
        } overflow-hidden`}
      >
        <div
          className="p-4 cursor-pointer hover:bg-white/50 transition-colors"
          onClick={() => toggleConflict(`${isCheckResult ? 'check-' : ''}${conflict.dependencyName}`)}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {getSeverityIcon(conflict.severity)}
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-800">{conflict.dependencyName}</span>
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full ${
                      conflict.severity === 'error'
                        ? 'bg-red-100 text-red-700'
                        : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {conflict.severity === 'error' ? '严重冲突' : '潜在冲突'}
                  </span>
                </div>
                <p className="text-sm text-slate-500 mt-0.5">
                  涉及 {conflict.packages.length} 个包
                </p>
              </div>
            </div>
            {isExpanded ? (
              <ChevronUp className="text-slate-400" size={20} />
            ) : (
              <ChevronDown className="text-slate-400" size={20} />
            )}
          </div>
        </div>

        {isExpanded && (
          <div className="px-4 pb-4 border-t border-slate-200/50 pt-4 space-y-4">
            <div>
              <h4 className="text-sm font-medium text-slate-700 mb-2 flex items-center gap-2">
                <Package size={14} />
                冲突的包版本要求
              </h4>
              <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="text-left px-3 py-2 font-medium text-slate-600">包名</th>
                      <th className="text-left px-3 py-2 font-medium text-slate-600">版本</th>
                      <th className="text-left px-3 py-2 font-medium text-slate-600">依赖类型</th>
                      <th className="text-left px-3 py-2 font-medium text-slate-600">要求范围</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {conflict.packages.map((pkg, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2 font-mono text-slate-800">{pkg.packageName}</td>
                        <td className="px-3 py-2 font-mono text-slate-600">{pkg.packageVersion}</td>
                        <td className="px-3 py-2">
                          <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                            {getDepTypeLabel(pkg.dependencyType)}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-indigo-600">{pkg.requiredRange}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {conflict.suggestedResolution && (
              <div className="bg-white rounded-lg border border-slate-200 p-4">
                <h4 className="text-sm font-medium text-slate-700 mb-3 flex items-center gap-2">
                  {getResolutionIcon(conflict.suggestedResolution.type)}
                  建议解决方案
                </h4>
                <div className="space-y-3">
                  <p className="text-sm text-slate-600">{conflict.suggestedResolution.description}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-slate-500">目标版本:</span>
                    <code className="px-2 py-1 bg-green-50 text-green-700 rounded border border-green-200 text-sm font-mono">
                      {conflict.suggestedResolution.targetVersion}
                    </code>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full ${
                        conflict.suggestedResolution.type === 'upgrade'
                          ? 'bg-green-100 text-green-700'
                          : conflict.suggestedResolution.type === 'downgrade'
                          ? 'bg-orange-100 text-orange-700'
                          : 'bg-blue-100 text-blue-700'
                      }`}
                    >
                      {conflict.suggestedResolution.type === 'upgrade'
                        ? '升级'
                        : conflict.suggestedResolution.type === 'downgrade'
                        ? '降级'
                        : '统一版本'}
                    </span>
                  </div>
                  {conflict.suggestedResolution.packagesToUpdate.length > 0 && (
                    <div>
                      <p className="text-sm text-slate-500 mb-2">需要更新的包:</p>
                      <div className="flex flex-wrap gap-2">
                        {conflict.suggestedResolution.packagesToUpdate.map((pkg, idx) => (
                          <span
                            key={idx}
                            className="text-xs px-2 py-1 bg-slate-100 text-slate-700 rounded font-mono"
                          >
                            {pkg}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-800 mb-2">依赖冲突检测</h1>
        <p className="text-slate-500">
          检测私有包间的依赖版本冲突，帮助您在发布前发现潜在问题
        </p>
      </div>

      <div className="grid lg:grid-cols-3 gap-6 mb-6">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-lg bg-red-50 flex items-center justify-center">
              <AlertCircle className="text-red-500" size={20} />
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-800">{result?.summary.errorCount ?? 0}</p>
              <p className="text-sm text-slate-500">严重冲突</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center">
              <AlertTriangle className="text-amber-500" size={20} />
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-800">{result?.summary.warningCount ?? 0}</p>
              <p className="text-sm text-slate-500">潜在冲突</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-lg bg-indigo-50 flex items-center justify-center">
              <Package className="text-indigo-500" size={20} />
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-800">{result?.summary.affectedPackages.length ?? 0}</p>
              <p className="text-sm text-slate-500">受影响包</p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-800">当前系统中的冲突</h2>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input
                  type="checkbox"
                  checked={includeDev}
                  onChange={(e) => setIncludeDev(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                包含开发依赖
              </label>
              <button
                onClick={loadConflicts}
                disabled={loading}
                className="flex items-center gap-2 px-3 py-2 text-sm text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-50"
              >
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                刷新
              </button>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-12">
              <RefreshCw size={24} className="animate-spin text-slate-400" />
            </div>
          ) : result?.hasConflicts ? (
            <div className="space-y-3">
              {result.conflicts.map((conflict) => renderConflictCard(conflict))}
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
              <CheckCircle className="mx-auto text-green-500 mb-3" size={48} />
              <h3 className="text-lg font-semibold text-slate-800 mb-1">没有检测到冲突</h3>
              <p className="text-slate-500">系统中所有私有包的依赖版本都是兼容的</p>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-800">预发布检测</h2>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <form onSubmit={handleCheck} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  包名 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={formData.packageName}
                  onChange={(e) => setFormData({ ...formData, packageName: e.target.value })}
                  placeholder="@scope/package-name"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  版本 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={formData.packageVersion}
                  onChange={(e) => setFormData({ ...formData, packageVersion: e.target.value })}
                  placeholder="1.0.0"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">生产依赖</label>
                <textarea
                  value={formData.dependencies}
                  onChange={(e) => setFormData({ ...formData, dependencies: e.target.value })}
                  placeholder="react: ^18.0.0&#10;lodash: ~4.17.0"
                  rows={3}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm font-mono"
                />
                <p className="text-xs text-slate-400 mt-1">每行一个，格式: 包名: 版本范围</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">开发依赖</label>
                <textarea
                  value={formData.devDependencies}
                  onChange={(e) => setFormData({ ...formData, devDependencies: e.target.value })}
                  placeholder="typescript: ^5.0.0"
                  rows={3}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">对等依赖</label>
                <textarea
                  value={formData.peerDependencies}
                  onChange={(e) => setFormData({ ...formData, peerDependencies: e.target.value })}
                  placeholder="react: >=16.8.0"
                  rows={3}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={checking || !formData.packageName || !formData.packageVersion}
                className="w-full py-2.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-medium text-sm flex items-center justify-center gap-2"
              >
                {checking ? (
                  <RefreshCw size={16} className="animate-spin" />
                ) : (
                  <AlertTriangle size={16} />
                )}
                {checking ? '检测中...' : '检测冲突'}
              </button>
            </form>
          </div>

          {checkResult && (
            <div className="space-y-3">
              <h3 className="text-sm font-medium text-slate-700">检测结果</h3>
              {checkResult.hasConflicts ? (
                checkResult.conflicts.map((conflict) => renderConflictCard(conflict, true))
              ) : (
                <div className="bg-green-50 border border-green-200 rounded-xl p-4 text-center">
                  <CheckCircle className="mx-auto text-green-500 mb-2" size={32} />
                  <p className="text-sm font-medium text-green-800">没有检测到冲突</p>
                  <p className="text-xs text-green-600 mt-1">可以安全发布</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
