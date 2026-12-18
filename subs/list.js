/* Subscriptions screen (placeholder from the foundation squad; the Subscriptions squad owns and replaces this file). See team/API.md. */
{
  'use strict';
  PA.register({
    id: 'list', label: 'Subscriptions', order: 20,
    mount(el) {
      el.append(PA.h('div', {class: 'head'}, PA.h('div', null, PA.h('h2', {text: 'Subscriptions'}), PA.h('p', {text: 'Every subscription you track, with filters and the cancel helper.'}))));
    },
  });
}
