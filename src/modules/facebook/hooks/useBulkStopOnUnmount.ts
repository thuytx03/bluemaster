import { useEffect } from "react"

/**
 * Trips a bulk run's stop ref when the panel unmounts, so
 * `runFacebookBulkAction` does not keep firing Facebook mutations from a
 * closed panel. One line per panel: `useBulkStopOnUnmount(bulkStopRef)`.
 */
export function useBulkStopOnUnmount(
  stopRef: React.MutableRefObject<boolean> | { current: boolean }
): void {
  useEffect(() => {
    return () => {
      stopRef.current = true
    }
  }, [stopRef])
}

export default useBulkStopOnUnmount
