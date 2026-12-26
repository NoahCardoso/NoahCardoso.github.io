// ChitChat in two boxes. There's no server on a static page, so `server` below
// stands in for it and passes the same events between the two windows:
//   POST /api/message, message received, typing, stop typing, join chat, leave chat
// The real one is Node, Express and Socket.IO: github.com/NoahCardoso/ChitChat
{
  const TYPING_TIMEOUT_MS = 3000; // same as the app
  const DELAY_MS = 150;           // so you can see one window react to the other

  const make = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };

  const people = {};
  const wire = document.getElementById('wire');

  function note(who, verb, event) {
    const li = make('li');
    li.append(make('span', '', `${who} ${verb} `), make('b', '', event));
    wire.append(li);
    while (wire.children.length > 60) wire.firstChild.remove();
    wire.scrollTop = wire.scrollHeight;
  }

  const server = {
    // Typing only goes to people who have the chat open. Messages go to
    // everyone in it, so they still get a notification.
    send(from, event, text) {
      note(from.name, 'sends', event);
      setTimeout(() => {
        for (const to of Object.values(people)) {
          if (to === from) continue;
          if (event === 'POST /api/message') {
            note(to.name, 'gets', 'message received');
            to.receive({ from: from.name, text });
          } else if (event.endsWith('typing') && to.open) {
            note(to.name, 'gets', event);
            to.showTyping(event === 'typing');
          }
        }
      }, DELAY_MS);
    },
  };

  class Person {
    constructor(name, other) {
      this.name = name;
      this.open = true;
      this.unread = 0;
      this.timer = null;

      const root = document.getElementById(`chat-${name.toLowerCase()}`);
      this.head = make('div', 'chat-head');
      this.toggle = make('button', '', 'Leave chat');
      this.toggle.type = 'button';
      this.head.append(make('b', '', `${name}'s screen`), this.toggle);

      this.list = make('ol', 'bubbles');
      this.list.setAttribute('role', 'log');
      this.list.setAttribute('aria-label', `Messages on ${name}'s screen`);
      this.list.tabIndex = 0;

      this.dots = make('p', 'dots');
      this.dots.hidden = true;
      this.dots.append(make('i'), make('i'), make('i'), make('span', 'sr', `${other} is typing`));

      this.away = make('p', 'away');
      this.away.hidden = true;

      this.form = make('form');
      this.input = make('input');
      Object.assign(this.input, { id: `say-${name.toLowerCase()}`, type: 'text', maxLength: 200,
        autocomplete: 'off', placeholder: `Type as ${name}` });
      this.input.setAttribute('aria-label', `Message as ${name}`);
      const button = make('button', '', 'Send');
      this.form.append(this.input, button);
      root.append(this.head, this.list, this.away, this.dots, this.form);

      this.input.addEventListener('input', () => this.typing());
      this.form.addEventListener('submit', e => { e.preventDefault(); this.say(this.input.value.trim()); });
      this.toggle.addEventListener('click', () => this.setOpen(!this.open));
      people[name] = this;
    }

    // Announce typing once, then again only after a pause.
    typing() {
      if (!this.timer) server.send(this, 'typing');
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.stopTyping(), TYPING_TIMEOUT_MS);
    }

    stopTyping() {
      if (!this.timer) return;
      clearTimeout(this.timer);
      this.timer = null;
      server.send(this, 'stop typing');
    }

    say(text) {
      if (!text) return;
      this.stopTyping();
      this.input.value = '';
      this.add({ from: this.name, text });
      server.send(this, 'POST /api/message', text);
    }

    receive(message) {
      this.add(message);
      if (!this.open) { this.unread++; this.showAway(); }
    }

    add({ from, text }) {
      this.list.append(make('li', from === this.name ? 'mine' : '', text));
      while (this.list.children.length > 60) this.list.firstChild.remove();
      this.list.scrollTop = this.list.scrollHeight;
    }

    showTyping(on) {
      this.dots.hidden = !on || !this.open;
      this.list.scrollTop = this.list.scrollHeight;
    }

    setOpen(open) {
      if (!open) this.stopTyping();
      this.open = open;
      this.unread = 0;
      note(this.name, 'sends', open ? 'join chat' : 'leave chat');
      this.toggle.textContent = open ? 'Leave chat' : 'Open chat';
      this.list.hidden = this.form.hidden = !open;
      this.away.hidden = open;
      this.dots.hidden = true;
      if (open) this.list.scrollTop = this.list.scrollHeight;
      else this.showAway();
    }

    showAway() {
      this.away.textContent = this.unread
        ? `${this.unread} new message${this.unread > 1 ? 's' : ''}`
        : `${this.name} has another chat open.`;
      this.away.classList.toggle('unread', this.unread > 0);
    }
  }

  const guest = new Person('Guest', 'Alex');
  const alex = new Person('Alex', 'Guest');

  for (const [from, text] of [
    ['Guest', 'can you send me the pdf file'],
    ['Alex', 'I thought you had it?'],
    ['Alex', 'is it still at the office?'],
    ['Alex', 'I can get it for tmrw'],
    ['Guest', 'the meeting is in 5 MINUTES'],
    ['Guest', 'I NEED IT ASAP!!!'],
    ['Alex', 'walmart'],
    ['Guest', 'WHAT!?'],
  ]) {
    guest.add({ from, text });
    alex.add({ from, text });
  }
}
