// The demo's guide. Everything a person can read lives here, not in components.

import { defineManifest } from '../src';

const en = (text: string) => ({ en: text });

/** Events the demo app records. The coverage test checks the manifest against them. */
export const DEMO_EVENTS = ['event.recipe_added', 'event.recipe_shared'] as const;

export const demoManifest = defineManifest({
  schema_version: 1,
  app_id: 'recipe-box',
  app_name: en('Recipe Box'),
  default_locale: 'en',
  welcome: {
    title: en('Welcome to Recipe Box'),
    body: en('Pick what you are here to do. You can change it later in the Guide Hub.'),
    default_role_id: 'cook',
  },
  roles: [
    {
      id: 'cook',
      label: en('Cook'),
      description: en('Collect recipes and share them.'),
      layout_id: 'layout-cook',
      primary_panels: ['panel-recipes', 'panel-editor'],
      welcome_tour_id: 'tour-first-recipe',
    },
    {
      id: 'taster',
      label: en('Taster'),
      description: en('Read what others have written.'),
      layout_id: 'layout-read',
      primary_panels: ['panel-editor'],
    },
  ],
  global_shortcuts: [{ keys: '?', description: en('Toggle contextual help') }],
  panels: [
    {
      id: 'panel-recipes',
      title: en('Recipes'),
      purpose: en('Every recipe in your box. Pick one to open it.'),
      common_tasks: [
        {
          label: en('Add a recipe'),
          action_id: 'recipe.add',
          tour_id: 'tour-first-recipe',
          anchor_id: 'btn-add',
          terms: ['new dish', 'create recipe'],
        },
      ],
      shortcuts: [{ keys: 'N', description: en('Add a recipe') }],
      tour_ids: ['tour-first-recipe'],
      empty_states: {
        no_data_yet: {
          title: en('Your box is empty'),
          description: en('Add a recipe to get started.'),
          primary_label: en('Add a recipe'),
          primary_action_id: 'recipe.add',
        },
        filtered_empty: {
          title: en('Nothing matches'),
          description: en('No recipe has those words in its name.'),
          primary_label: en('Clear search'),
          primary_action_id: 'filter.clear',
        },
      },
    },
    {
      id: 'panel-editor',
      title: en('Recipe'),
      purpose: en('The recipe you picked. Share it when it is ready.'),
      common_tasks: [
        {
          label: en('Share this recipe'),
          action_id: 'recipe.share',
          anchor_id: 'btn-share',
          terms: ['send', 'publish'],
        },
      ],
      empty_states: {
        no_data_yet: {
          title: en('No recipe open'),
          description: en('Pick a recipe on the left, or add one.'),
          primary_label: en('Add a recipe'),
          primary_action_id: 'recipe.add',
        },
      },
    },
  ],
  checklist: [
    {
      id: 'chk-add',
      role_ids: ['cook'],
      kind: 'try',
      title: en('Add your first recipe'),
      summary: en('Use Add recipe to start a new card.'),
      action_id: 'recipe.add',
      tour_id: 'tour-first-recipe',
      panel_id: 'panel-recipes',
      complete_on_event: 'event.recipe_added',
    },
    {
      id: 'chk-open',
      kind: 'learn',
      title: en('Open a recipe'),
      summary: en('Click into the recipe panel to read one.'),
      panel_id: 'panel-editor',
      complete_on_panel: 'panel-editor',
    },
    {
      id: 'chk-allergens',
      kind: 'check',
      title: en('Read the allergen note'),
      summary: en('Shared recipes should list allergens. Mark this when you have read it.'),
    },
  ],
  tours: [
    {
      id: 'tour-first-recipe',
      role_ids: ['cook'],
      title: en('Your first recipe'),
      description: en('Add a recipe, check it, and share it. Nothing you do in the lesson is kept.'),
      practice_allowed: true,
      steps: [
        {
          id: 'step-intro',
          kind: 'info',
          anchor_id: 'btn-add',
          panel_id: 'panel-recipes',
          title: en('Start here'),
          body: en('New recipes begin with this button.'),
        },
        {
          id: 'step-add',
          kind: 'action',
          anchor_id: 'btn-add',
          panel_id: 'panel-recipes',
          title: en('Add a recipe'),
          body: en('Go ahead: the lesson follows what you do.'),
          action_prompt: en('Click Add recipe'),
          advance_on_action: 'recipe.add',
          advance_on_event: 'event.recipe_added',
          expected_event: 'event.recipe_added',
        },
        {
          id: 'step-check',
          kind: 'check',
          anchor_id: 'btn-share',
          panel_id: 'panel-editor',
          title: en('Check before sharing'),
          body: en('Sharing sends the recipe as it is now.'),
          check_prompt: en('Confirm the recipe has a name you are happy with.'),
          // The button only exists once a recipe is open, which the step before causes.
          skip_if_unmounted: false,
        },
        {
          id: 'step-share',
          kind: 'action',
          anchor_id: 'btn-share',
          panel_id: 'panel-editor',
          title: en('Share it'),
          body: en('Send the recipe to your household.'),
          action_prompt: en('Click Share'),
          advance_on_action: 'recipe.share',
          advance_on_event: 'event.recipe_shared',
          expected_event: 'event.recipe_shared',
          skip_if_unmounted: false,
        },
      ],
    },
  ],
  topics: [
    {
      id: 'topic-find',
      question: en('How do I find a recipe?'),
      answer: en('Type part of its name in the search box above the list.'),
      terms: ['search', 'look up', 'filter'],
      anchor_id: 'input-search',
      panel_ids: ['panel-recipes'],
    },
    {
      id: 'topic-share',
      question: en('Who sees a recipe I share?'),
      answer: en('Only the people in your household. Sharing never makes a recipe public.'),
      terms: ['privacy', 'send', 'publish'],
      anchor_id: 'btn-share',
      action_id: 'recipe.share',
      panel_ids: ['panel-editor'],
    },
  ],
  beacons: [
    {
      id: 'beacon-search',
      anchor_id: 'input-search',
      panel_id: 'panel-recipes',
      title: en('Find recipes fast'),
      body: en('Search by any word in the name.'),
      show_on_first_run: true,
    },
  ],
  empty_states: {
    no_data_yet: {
      title: en('Nothing here yet'),
      description: en('Add a recipe to get started.'),
      primary_label: en('Add a recipe'),
      primary_action_id: 'recipe.add',
    },
    filtered_empty: {
      title: en('Nothing matches'),
      description: en('Try fewer or different words.'),
      primary_label: en('Clear search'),
      primary_action_id: 'filter.clear',
    },
    not_configured: {
      title: en('Not set up yet'),
      description: en('This area needs setting up before it can show anything.'),
    },
    permission_limited: {
      title: en('You cannot see this'),
      description: en('Ask the owner of this box for access.'),
    },
  },
});
