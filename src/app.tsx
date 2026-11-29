import React, { useEffect, useState, useCallback } from 'react';
import { Box, Text, useApp, useInput } from 'ink';
import {
  DashboardData,
  fetchDashboardData,
  updateFeatureState,
} from './api.js';

export default function App() {
  const { exit } = useApp();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState('Connected to self-hosted Flagsmith');

  const [rowIdx, setRowIdx] = useState(0);
  const [colIdx, setColIdx] = useState(0);
  const [driftsOnly, setDriftsOnly] = useState(false);

  const loadData = useCallback(async (msg?: string) => {
    try {
      setError(null);
      const result = await fetchDashboardData();
      setData(result);
      if (msg) setStatusMsg(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const visibleRows = data
    ? driftsOnly
      ? data.rows.filter((r) => r.hasDrift)
      : data.rows
    : [];

  useEffect(() => {
    if (visibleRows.length > 0 && rowIdx >= visibleRows.length) {
      setRowIdx(visibleRows.length - 1);
    }
  }, [visibleRows.length, rowIdx]);

  useInput(async (input, key) => {
    if (input === 'q' || (key.ctrl && input === 'c')) {
      exit();
      return;
    }

    if (busy || !data) return;

    if (input === 'r') {
      setBusy(true);
      setStatusMsg('Refreshing from Flagsmith...');
      await loadData('Refreshed live state from Flagsmith');
      setBusy(false);
      return;
    }

    if (input === 'f') {
      setDriftsOnly((prev) => !prev);
      setRowIdx(0);
      return;
    }

    if (visibleRows.length === 0 || data.environments.length === 0) return;

    if (key.upArrow || input === 'k') {
      setRowIdx((r) => Math.max(0, r - 1));
    } else if (key.downArrow || input === 'j') {
      setRowIdx((r) => Math.min(visibleRows.length - 1, r + 1));
    } else if (key.leftArrow || input === 'h') {
      setColIdx((c) => Math.max(0, c - 1));
    } else if (key.rightArrow || input === 'l') {
      setColIdx((c) => Math.min(data.environments.length - 1, c + 1));
    } else if (input === ' ' || key.return) {
      const row = visibleRows[rowIdx];
      const env = data.environments[colIdx];
      const state = row.states[env.api_key];
      if (!state) return;

      const nextEnabled = !state.enabled;
      setBusy(true);
      const t0 = Date.now();
      setStatusMsg(`Toggling ${row.feature.name} in ${env.name}...`);
      try {
        await updateFeatureState(env.api_key, state, nextEnabled);
        await loadData(
          `✓ ${row.feature.name} → ${nextEnabled ? 'ON' : 'OFF'} in ${env.name} (${Date.now() - t0}ms)`
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    } else if (input === 'p') {
      if (colIdx >= data.environments.length - 1) {
        setStatusMsg('Already on the rightmost environment — select an earlier env to promote');
        return;
      }
      const row = visibleRows[rowIdx];
      const srcEnv = data.environments[colIdx];
      const dstEnv = data.environments[colIdx + 1];
      const srcState = row.states[srcEnv.api_key];
      const dstState = row.states[dstEnv.api_key];
      if (!srcState || !dstState) return;

      setBusy(true);
      setStatusMsg(`Promoting ${row.feature.name}: ${srcEnv.name} → ${dstEnv.name}...`);
      try {
        await updateFeatureState(dstEnv.api_key, dstState, srcState.enabled, srcState.feature_state_value);
        await loadData(
          `✓ Promoted ${row.feature.name} (${srcState.enabled ? 'ON' : 'OFF'}) from ${srcEnv.name} → ${dstEnv.name}`
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    } else if (input === 's') {
      const row = visibleRows[rowIdx];
      const srcEnv = data.environments[colIdx];
      const srcState = row.states[srcEnv.api_key];
      if (!srcState) return;

      setBusy(true);
      setStatusMsg(`Syncing ${row.feature.name} across all environments to match ${srcEnv.name}...`);
      try {
        await Promise.all(
          data.environments.map(async (env) => {
            if (env.api_key === srcEnv.api_key) return;
            const targetState = row.states[env.api_key];
            if (!targetState) return;
            await updateFeatureState(env.api_key, targetState, srcState.enabled, srcState.feature_state_value);
          })
        );
        await loadData(
          `✓ Synced ${row.feature.name} across all environments to match ${srcEnv.name} (${srcState.enabled ? 'ON' : 'OFF'})`
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    }
  });

  if (loading) {
    return (
      <Box padding={1}>
        <Text color="cyan">Loading flags from self-hosted Flagsmith...</Text>
      </Box>
    );
  }

  if (error && !data) {
    return (
      <Box flexDirection="column" padding={1} borderStyle="round" borderColor="red">
        <Text color="red" bold>Error connecting to Flagsmith</Text>
        <Text>{error}</Text>
        <Text dimColor>Check Docker (http://localhost:8000) and FLAGSMITH_API_KEY in .env</Text>
      </Box>
    );
  }

  if (!data) return null;

  const driftCount = data.rows.filter((r) => r.hasDrift).length;
  const STATUS_W = 10;
  const FLAG_W = 25;
  const ENV_W = 18;

  return (
    <Box flexDirection="column" padding={1}>
      {/* Header */}
      <Box
        justifyContent="space-between"
        borderStyle="round"
        borderColor="cyan"
        paddingX={1}
        width={STATUS_W + FLAG_W + data.environments.length * ENV_W + 4}
      >
        <Box flexShrink={0}>
          <Text bold color="cyan">FLAGDIFF</Text>
          <Text dimColor> │ </Text>
          <Text bold>{data.project.name}</Text>
        </Box>
        <Box flexShrink={0}>
          {driftCount > 0 ? (
            <Text backgroundColor="red" color="white" bold>
              {` ${driftCount} DRIFT${driftCount > 1 ? 'S' : ''} `}
            </Text>
          ) : (
            <Text backgroundColor="green" color="black" bold>
              {' ALL IN SYNC '}
            </Text>
          )}
        </Box>
      </Box>

      {/* Subheader */}
      <Box marginTop={1} marginBottom={1} justifyContent="space-between">
        <Text dimColor>
          Showing {visibleRows.length} of {data.rows.length} flags
          {driftsOnly ? ' (Filter: DRIFTS ONLY)' : ' (Filter: ALL)'}
        </Text>
        {busy && <Text color="yellow">Updating Flagsmith...</Text>}
      </Box>

      {/* Table Header */}
      <Box borderStyle="single" borderBottom={true} borderTop={false} borderLeft={false} borderRight={false} borderColor="gray">
        <Box width={STATUS_W} flexShrink={0}>
          <Text bold color="gray" wrap="truncate">STATUS</Text>
        </Box>
        <Box width={FLAG_W} flexShrink={0}>
          <Text bold color="white" wrap="truncate">FEATURE FLAG</Text>
        </Box>
        {data.environments.map((env, cIdx) => (
          <Box key={env.id} width={ENV_W} flexShrink={0}>
            <Text bold color={cIdx === colIdx ? 'cyan' : 'white'} wrap="truncate">
              {env.name.toUpperCase()}
            </Text>
          </Box>
        ))}
      </Box>

      {/* Table Rows */}
      {visibleRows.length === 0 ? (
        <Box paddingY={1}>
          <Text color="green">No drifted flags found! Press 'f' to show all flags.</Text>
        </Box>
      ) : (
        visibleRows.map((row, rIdx) => {
          const isRowSelected = rIdx === rowIdx;
          return (
            <Box key={row.feature.id}>
              <Box width={STATUS_W} flexShrink={0}>
                <Text color={row.hasDrift ? 'red' : 'green'} bold={row.hasDrift} wrap="truncate">
                  {row.hasDrift ? '! DRIFT' : '✓ SYNC'}
                </Text>
              </Box>
              <Box width={FLAG_W} flexShrink={0}>
                <Text
                  color={row.hasDrift ? 'red' : isRowSelected ? 'cyan' : 'white'}
                  bold={isRowSelected || row.hasDrift}
                  wrap="truncate"
                >
                  {row.feature.name}
                </Text>
              </Box>
              {data.environments.map((env, cIdx) => {
                const state = row.states[env.api_key];
                const isSelected = isRowSelected && cIdx === colIdx;
                const enabled = state?.enabled ?? false;
                const val =
                  state?.feature_state_value !== null &&
                  state?.feature_state_value !== undefined &&
                  state?.feature_state_value !== ''
                    ? ` (${String(state.feature_state_value)})`
                    : '';
                const label = `${enabled ? '● ON' : '○ OFF'}${val}`;

                return (
                  <Box key={env.id} width={ENV_W} flexShrink={0}>
                    <Text
                      backgroundColor={isSelected ? 'cyan' : undefined}
                      color={isSelected ? 'black' : enabled ? 'green' : 'gray'}
                      bold={isSelected || enabled}
                      wrap="truncate"
                    >
                      {isSelected ? ` ${label} ` : ` ${label}`}
                    </Text>
                  </Box>
                );
              })}
            </Box>
          );
        })
      )}

      {/* Footer */}
      <Box marginTop={1} flexDirection="column" borderStyle="round" borderColor={error ? 'red' : 'gray'} paddingX={1}>
        <Text color={error ? 'red' : 'green'} wrap="truncate">{error || statusMsg}</Text>
        <Text dimColor wrap="truncate">
          [↑↓←→] Move  [Space] Toggle  [p] Promote  [s] Sync Row  [f] Drifts  [r] Refresh  [q] Quit
        </Text>
      </Box>
    </Box>
  );
}