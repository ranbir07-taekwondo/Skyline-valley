import { useEffect } from 'react';
import { CityBuilderOverlays } from './components/CityBuilderOverlays';
import { mountCityBuilder } from './game/engine';

export default function App() {
  useEffect(() => {
    const engine = mountCityBuilder();
    return () => {
      engine.dispose();
    };
  }, []);

  return <CityBuilderOverlays />;
}
