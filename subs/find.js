/* Find screen (placeholder from the foundation squad; the Find squad owns and replaces this file). See team/API.md. */
{
  'use strict';
  PA.register({
    id: 'find', label: 'Find', order: 30,
    mount(el) {
      el.append(PA.h('div', {class: 'head'}, PA.h('div', null, PA.h('h2', {text: 'Find'}), PA.h('p', {text: 'Scan your Gmail for subscriptions and review what it finds.'}))));
    },
  });
}
