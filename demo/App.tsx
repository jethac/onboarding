// A small app wired to the guide: two panels, three actions, two events.

import { useRef, useState } from 'react';
import {
  GuideAnchor,
  GuideHelpButton,
  GuideLayer,
  GuidePanel,
  GuideProvider,
  HonestEmptyState,
  useGuide,
  useGuideAction,
  useGuideRoleLayout,
  type GuideController,
  type GuideTheme,
  type PracticeHook,
} from '../src';

interface Recipe {
  id: number;
  name: string;
  shared: boolean;
}

const STARTERS = ['Tomato soup', 'Lemon rice', 'Apple crumble', 'Flatbread'];

function RecipeBox({ onTheme, theme }: { onTheme(theme: GuideTheme): void; theme: GuideTheme }) {
  const guide = useGuide();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [wide, setWide] = useState(false);
  const nextId = useRef(1);

  const add = useGuideAction('recipe.add', () => {
    const id = nextId.current++;
    const name = STARTERS[(id - 1) % STARTERS.length]!;
    setRecipes((list) => [...list, { id, name, shared: false }]);
    setOpenId(id);
    setQuery('');
    guide.recordEvent('event.recipe_added');
  });
  const share = useGuideAction('recipe.share', () => {
    if (openId === null) return;
    setRecipes((list) => list.map((r) => (r.id === openId ? { ...r, shared: true } : r)));
    guide.recordEvent('event.recipe_shared');
  });
  const remove = useGuideAction('recipe.delete', () => {
    setRecipes((list) => list.filter((r) => r.id !== openId));
    setOpenId(null);
  });
  useGuideAction('filter.clear', () => setQuery(''));
  useGuideRoleLayout('layout-cook', () => setWide(false));
  useGuideRoleLayout('layout-read', () => setWide(true));

  // Practice: remember the real recipes, and put them back when the lesson ends.
  const saved = useRef<{ recipes: Recipe[]; openId: number | null } | null>(null);
  const live = useRef({ recipes, openId });
  live.current = { recipes, openId };
  const practice = useRef<Partial<PracticeHook>>({
    enterSandbox: () => {
      saved.current = live.current;
    },
    exitSandboxDiscard: () => {
      if (!saved.current) return;
      setRecipes(saved.current.recipes);
      setOpenId(saved.current.openId);
      saved.current = null;
    },
    isActionBlocked: (actionId) => actionId === 'recipe.delete',
  });
  guide.controller.setPracticeHook(practice.current);

  const shown = recipes.filter((r) => r.name.toLowerCase().includes(query.trim().toLowerCase()));
  const open = recipes.find((r) => r.id === openId) ?? null;

  return (
    <div className="demo">
      <header className="demo__bar">
        <strong>Recipe Box</strong>
        <span className="demo__grow" />
        <button onClick={() => guide.openHub()}>Guide</button>
        <button onClick={() => guide.openChecklist()}>Checklist</button>
        <button onClick={() => onTheme(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? 'Light' : 'Dark'}
        </button>
        <button onClick={() => guide.controller.resetGuide()}>Reset guide</button>
        <GuideHelpButton />
      </header>
      <main className={wide ? 'demo__main demo__main--read' : 'demo__main'}>
        <GuidePanel id="panel-recipes" as="section" className="demo__panel">
          <div className="demo__row">
            <GuideAnchor id="btn-add">
              <button className="demo__primary" onClick={add}>
                Add recipe
              </button>
            </GuideAnchor>
            <GuideAnchor id="input-search" label="Search recipes">
              <input
                type="search"
                placeholder="Search recipes"
                aria-label="Search recipes"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </GuideAnchor>
          </div>
          {shown.length === 0 ? (
            <HonestEmptyState kind={recipes.length === 0 ? 'no_data_yet' : 'filtered_empty'} panelId="panel-recipes" />
          ) : (
            <ul className="demo__list">
              {shown.map((recipe) => (
                <li key={recipe.id}>
                  <button
                    className={recipe.id === openId ? 'demo__item demo__item--open' : 'demo__item'}
                    onClick={() => setOpenId(recipe.id)}
                  >
                    {recipe.name}
                    {recipe.shared && <small> · shared</small>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </GuidePanel>
        <GuidePanel id="panel-editor" as="section" className="demo__panel">
          {open === null ? (
            <HonestEmptyState kind="no_data_yet" panelId="panel-editor" />
          ) : (
            <>
              <h2>{open.name}</h2>
              <p>{open.shared ? 'Shared with your household.' : 'Only you can see this recipe.'}</p>
              <div className="demo__row">
                <GuideAnchor id="btn-share">
                  <button className="demo__primary" onClick={share}>
                    Share
                  </button>
                </GuideAnchor>
                <button onClick={remove}>Delete</button>
              </div>
            </>
          )}
        </GuidePanel>
      </main>
    </div>
  );
}

export function App({ controller }: { controller: GuideController }) {
  const [theme, setTheme] = useState<GuideTheme>('light');
  return (
    <div className="demo-theme" data-theme={theme}>
      <GuideProvider controller={controller} theme={theme}>
        <RecipeBox theme={theme} onTheme={setTheme} />
        <GuideLayer />
      </GuideProvider>
    </div>
  );
}
