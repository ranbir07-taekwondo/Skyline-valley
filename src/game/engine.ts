// @ts-ignore Plain JS simulation controller bundled cleanly by Vite (allowJs).
import { CityBuilderApp as CityBuilderController } from './cityApp.js';
import type { SavedCityState } from './types';

export interface CityBuilderHandle {
  serializeCity(): SavedCityState;
  dispose(): void;
}

export class CityBuilderApp implements CityBuilderHandle {
  private readonly controller: CityBuilderHandle;

  constructor() {
    this.controller = new (CityBuilderController as unknown as new () => CityBuilderHandle)();
  }

  public serializeCity(): SavedCityState {
    return this.controller.serializeCity();
  }

  public dispose(): void {
    this.controller.dispose();
  }
}

export function mountCityBuilder(): CityBuilderHandle {
  return new CityBuilderApp();
}
