// What counts as a test file, for the protect-tests hook and the factory's factory-prove: one definition, so a
// layout added for one is known to both.
export const TEST_FILE = /(^|\/)((test|tests|__tests__|commonTest|androidUnitTest|androidInstrumentedTest|iosTest|e2e)\/|maestro\/flows\/)|(Test|Tests|Spec)\.(kt|swift|cs)$|\.(test|spec)\.(ts|tsx|js|jsx|mjs|cjs|mts)$|_test\.(go|py)$|(^|\/)test_[^/]+\.py$/;
