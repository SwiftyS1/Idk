/* Overview screen (placeholder from the foundation squad; the Overview squad owns and replaces this file). See team/API.md. */
{
  'use strict';
  PA.register({
    id: 'overview', label: 'Overview', order: 10,
    mount(el) {
      el.append(PA.h('div', {class: 'head'}, PA.h('div', null, PA.h('h2', {text: 'Overview'}), PA.h('p', {text: 'Your monthly and yearly totals, renewals and trials ending will show here.'}))));
    },
  });
}
