/* Insights screen (placeholder from the foundation squad; the Insights squad owns and replaces this file). See team/API.md. */
{
  'use strict';
  PA.register({
    id: 'insights', label: 'Insights', order: 40,
    mount(el) {
      el.append(PA.h('div', {class: 'head'}, PA.h('div', null, PA.h('h2', {text: 'Insights'}), PA.h('p', {text: 'Spending by category, price increases and possible savings.'}))));
    },
  });
}
