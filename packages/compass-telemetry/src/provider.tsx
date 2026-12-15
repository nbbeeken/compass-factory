import React, { useRef, useContext } from 'react';
import { createServiceLocator } from '@mongodb-js/compass-app-registry';
import { useLogger } from '@mongodb-js/compass-logging/provider';
import type { types } from '@mongodb-js/mdb-experiment-js';
import {
  useCurrentValueRef,
  useInitialValue,
} from '@mongodb-js/compass-components';
import { createTrack, type TelemetryServiceOptions } from './generic-track';
import type { TrackFunction } from './types';
import type { ExperimentTestName } from './growth-experiments';
import { ExperimentationContext } from './experimentation-provider';

const noop = () => {
  // noop
};

export function createNoopTrack(): TrackFunction {
  return noop;
}

export const TelemetryContext =
  React.createContext<TrackFunction>(createNoopTrack());

export const TelemetryProvider: React.FC<{
  options: Omit<TelemetryServiceOptions, 'logger'>;
  children?: React.ReactNode;
}> = ({ options, children }) => {
  const logger = useLogger('COMPASS-TELEMETRY');
  const trackFn = useInitialValue(() => {
    return createTrack({
      logger,
      ...options,
    });
  });
  return (
    <TelemetryContext.Provider value={trackFn}>
      {children}
    </TelemetryContext.Provider>
  );
};

export const telemetryLocator = createServiceLocator(
  useTelemetry.bind(null),
  'telemetryLocator'
);

export function useTelemetry(): TrackFunction {
  const track = React.useContext(TelemetryContext);
  if (!track) {
    throw new Error('Telemetry service is missing from React context');
  }
  return track;
}

export interface ExperimentationServices {
  assignExperiment: (
    experimentName: ExperimentTestName,
    options?: types.AssignOptions<string>
  ) => Promise<types.AsyncStatus | null>;
  getAssignment: (
    experimentName: ExperimentTestName,
    trackIsInSample: boolean,
    options?: types.GetAssignmentOptions<types.TypeData>
  ) => Promise<types.SDKAssignment<ExperimentTestName, string> | null>;
}

// Service locator for experimentation services (non-component access)
export const experimentationServiceLocator = createServiceLocator(
  function useExperimentationServices(): ExperimentationServices {
    const { assignExperiment, getAssignment } = useContext(
      ExperimentationContext
    );
    return { assignExperiment, getAssignment };
  },
  'experimentationServiceLocator'
);

/**
 * @deprecated instead of using HOC, refactor class component to functional
 * component
 */
function withTelemetry<P extends { track?: TrackFunction }>(
  ReactComponent: React.ComponentType<P>
): React.FunctionComponent<Omit<P, 'track'>> {
  const WithTelemetry = (props: Omit<P, 'track'> & React.Attributes) => {
    const track = useTelemetry();
    return React.createElement(ReactComponent, { ...props, track } as P);
  };
  return WithTelemetry;
}

export { withTelemetry };

/**
 * Hook that allows to track telemetry events as a side effect of dependencies changing.
 *
 * @param {function(TrackFunction): void} onChange - Function to be called when dependencies change. Receives the current track as an argument.
 * @param {unknown[]} dependencies - Array of dependencies to watch for changes.
 * @param {Object} [options]
 * @param {boolean} [options.skipOnMount=false] - If true, the onChange function is skipped on the initial mount.
 *
 * @example
 * useTrackOnChange((track) => {
 *   if (isShellOpen) { track('Shell Opened', {}, { id: 'connection123' }) }
 * }, [isShellOpen], { skipOnMount: true });
 */
export function useTrackOnChange(
  onChange: (track: TrackFunction) => void,
  dependencies: unknown[],
  options: { skipOnMount: boolean } = { skipOnMount: false }
) {
  const onChangeRef = useCurrentValueRef(onChange);
  const track = useTelemetry();
  const initialRef = useRef<boolean>(true);
  React.useEffect(() => {
    if (options.skipOnMount && initialRef.current) {
      initialRef.current = false;
      return;
    }
    onChangeRef.current(track);
    // The caller owns `dependencies` and forwards them here, so they cannot be
    // listed statically.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...dependencies, track, options.skipOnMount, onChangeRef]);
}

/**
 * Hook that fires Experiment Viewed if user is in an experiment
 *
 * @param testName - The name of the experiment to track.
 * @param shouldFire - A boolean indicating whether to fire the event. Defaults to true.
 *
 * @example
 * useFireExperimentViewed({
 *   testName: ExperimentTestNames.searchActivationProgramP2,
 *   shouldFire: enableMockDataGenerator,
 * });
 */
export const useFireExperimentViewed = ({
  testName,
  shouldFire = true,
}: {
  testName: ExperimentTestName;
  shouldFire?: boolean;
}) => {
  useTrackOnChange(
    (track: TrackFunction) => {
      if (!shouldFire) {
        return;
      }
      track('Experiment Viewed', {
        test_name: testName,
      });
    },
    [shouldFire, testName],
    undefined
  );
};

export type { TrackFunction };
export {
  ExperimentTestNames,
  ExperimentTestGroups,
} from './growth-experiments';
export type {
  ExperimentTestName,
  ExperimentTestGroup,
} from './growth-experiments';
export { useAssignment, useTrackInSample } from './experimentation-provider';

// @experiment Search Activation Program P2 | Jira Epic: CLOUDP-331931
export { useSearchActivationProgramP2 } from './search-activation-program-p2';
