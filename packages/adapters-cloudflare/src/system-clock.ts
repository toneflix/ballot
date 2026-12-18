import type { Clock } from '@ballot/app';

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}
