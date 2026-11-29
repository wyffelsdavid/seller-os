import { StoreProvider, useStore } from './lib/store';
import { useRoute } from './lib/router';
import { UiProvider } from './components/ui';
import { Layout, useTheme } from './components/Layout';
import { PeriodProvider } from './components/Period';
import Dashboard from './pages/Dashboard';
import Products from './pages/Products';
import Inventory from './pages/Inventory';
import Sales from './pages/Sales';
import Costs from './pages/Costs';
import Ads from './pages/Ads';
import Finance from './pages/Finance';
import Reinvest from './pages/Reinvest';
import Reports from './pages/Reports';
import SettingsPage from './pages/Settings';
import Onboarding from './pages/Onboarding';

function Router() {
  const route = useRoute();
  const { data, loaded } = useStore();
  useTheme();
  if (!loaded) return <div className="min-h-screen flex items-center justify-center text-ink-400 text-sm">Laden…</div>;
  if (!data.settings.onboarded) return <Onboarding />;
  const [, page, sub] = route.split('/');
  let el;
  switch (page) {
    case 'producten': el = <Products id={sub} />; break;
    case 'voorraad': el = <Inventory />; break;
    case 'verkopen': el = <Sales />; break;
    case 'kosten': el = <Costs />; break;
    case 'advertenties': el = <Ads />; break;
    case 'financieel': el = <Finance />; break;
    case 'herinvesteren': el = <Reinvest />; break;
    case 'rapporten': el = <Reports />; break;
    case 'instellingen': el = <SettingsPage />; break;
    default: el = <Dashboard />;
  }
  return <Layout route={route}>{el}</Layout>;
}

export default function App() {
  return (
    <StoreProvider>
      <UiProvider>
        <PeriodProvider>
          <Router />
        </PeriodProvider>
      </UiProvider>
    </StoreProvider>
  );
}
