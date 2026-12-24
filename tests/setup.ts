import { afterEach } from 'vitest';

// Tests that play a whole stage never wait for anything. On a slow machine a file of them can take more than a
// minute, and Vitest, unable to report in between, gives up ("Timeout calling onTaskUpdate") although every test
// passed. So each test lets it report. Taken before any test can put a fake clock in its place.
const pause = setImmediate;
afterEach(() => new Promise<void>((done) => void pause(done)));
