// Вхід редакторів і спільна база міток
if (FIREBASE && !window.firebase) {
  say('Не вдалося завантажити мітки. Перевір інтернет і онови сторінку.');
} else if (FIREBASE) {
  firebase.initializeApp(FIREBASE);
  db = firebase.firestore();
  const auth = firebase.auth(),
    // Firebase вимагає формат пошти, тому до логіна додаємо неіснуючу адресу
    mail = (l) => l + '@editor.invalid',
    MOVED = KEY + '-moved';
  let mayEdit = false, // чи дав адмін доступ; canEdit вмикає сам редактор кнопкою
    loaded = false,
    offMe = null,
    offAll = null;
  const old = () => {
    try {
      return localStorage.getItem(MOVED) ? [] : clean(JSON.parse(localStorage.getItem(KEY)));
    } catch (e) {
      return [];
    }
  };
  const offerMove = () => {
    $('move').hidden = !(mayEdit && loaded && (!marks.length || old().length));
  };
  $('acc').hidden = false;

  db.collection('marks').onSnapshot(
    (s) => {
      marks = s.docs
        .flatMap((d) => clean([d.data()]).map((m) => ({ ...m, id: d.id })))
        .sort((a, b) => a.name.localeCompare(b.name, 'uk', { numeric: true }));
      if (!s.metadata.fromCache) loaded = true;
      offerMove();
      refresh();
    },
    (e) => {
      console.error(e);
      say('Не вдалося завантажити мітки. Онови сторінку.');
    },
  );

  $('move').onclick = async () => {
    const mine = old();
    $('move').disabled = true;
    if (await addAll(mine.length ? mine : clean(GIFTS))) {
      try {
        localStorage.setItem(MOVED, '1');
      } catch (e) {}
    }
    $('move').disabled = false;
    offerMove();
  };

  // Без цієї кнопки редактор лише дивиться карту й не зсуне мітку випадково
  function setMode(yes) {
    if (yes !== canEdit) {
      canEdit = yes;
      map.closePopup();
      draw();
    }
    document.body.classList.toggle('edit', yes);
    $('mode').textContent = yes ? '✓ Готово' : '✏️ Редагувати';
    $('mode').setAttribute('aria-pressed', yes);
  }
  $('mode').onclick = () => setMode(!canEdit);

  function setRole(user, login, role) {
    const edit = role === 'editor' || role === 'admin';
    if (edit !== mayEdit) {
      mayEdit = edit;
      $('mode').hidden = !edit;
      setMode(false);
    }
    $('login').hidden = !!user;
    $('logout').hidden = !user;
    $('people').hidden = role !== 'admin';
    $('who').textContent = !user
      ? ''
      : edit
        ? `${login}, у тебе є доступ. Щоб змінювати мітки, натисни на карті «Редагувати».`
        : role === 'pending'
          ? `${login}, заявку надіслано. Редагувати зможеш, коли адмін дасть доступ.`
          : 'Перевіряю доступ…';
    offerMove();
    if (role === 'admin' && !offAll) offAll = db.collection('editors').onSnapshot(people, console.error);
    if (role !== 'admin' && offAll) {
      offAll();
      offAll = null;
      $('staff').close();
    }
  }

  auth.onAuthStateChanged((u) => {
    offMe?.();
    offMe = null;
    if (!u) return setRole(null);
    const login = u.email.split('@')[0],
      ref = db.collection('editors').doc(u.uid);
    setRole(u, login);
    offMe = ref.onSnapshot(
      (s) => {
        if (s.exists) setRole(u, login, s.data().role);
        else if (!s.metadata.fromCache) ref.set({ login, role: 'pending' }).catch(fail);
      },
      (e) => {
        console.error(e);
        setRole(u, login);
        say('Не вдалося перевірити доступ. Онови сторінку.');
      },
    );
  });

  function people(s) {
    const u = $('staff').querySelector('ul');
    u.textContent = '';
    let wait = 0;
    s.docs.forEach((d) => {
      const { login, role } = d.data(),
        li = document.createElement('li'),
        t = document.createElement('span');
      t.textContent = login;
      li.append(t);
      if (role === 'admin') li.append('адмін');
      else {
        const b = document.createElement('button'),
          on = role === 'editor';
        if (!on) wait++;
        b.textContent = on ? 'Забрати доступ' : 'Дати доступ';
        if (!on) b.className = 'pri';
        b.onclick = () => d.ref.update({ role: on ? 'pending' : 'editor' }).catch(fail);
        li.append(b);
      }
      u.append(li);
    });
    $('people').textContent = wait ? `Редактори (без доступу: ${wait})` : 'Редактори';
  }

  const dlg = $('auth'),
    f = dlg.querySelector('form'),
    msg = dlg.querySelector('.msg');
  const ERR = {
    'auth/email-already-in-use': 'Такий логін уже зайнятий.',
    'auth/invalid-credential': 'Неправильний логін або пароль.',
    'auth/user-not-found': 'Неправильний логін або пароль.',
    'auth/wrong-password': 'Неправильний логін або пароль.',
    'auth/user-disabled': 'Цей логін заблоковано.',
    'auth/weak-password': 'Пароль заслабкий, придумай довший.',
    'auth/too-many-requests': 'Забагато спроб. Зачекай кілька хвилин.',
    'auth/network-request-failed': 'Немає звʼязку. Перевір інтернет.',
  };
  $('login').onclick = () => {
    msg.textContent = '';
    dlg.showModal();
  };
  $('logout').onclick = () => auth.signOut();
  $('people').onclick = () => $('staff').showModal();
  document.querySelectorAll('.dlg .x').forEach((b) => (b.onclick = () => b.closest('dialog').close()));
  f.onsubmit = async (e) => {
    e.preventDefault();
    const isNew = e.submitter?.value === 'new',
      login = f.elements.login.value.trim().toLowerCase(),
      pass = f.elements.pass.value,
      btns = f.querySelectorAll('.row button');
    msg.textContent = !/^[a-z0-9_]{3,20}$/.test(login)
      ? 'Логін: 3–20 латинських літер, цифр або _.'
      : isNew && pass.length < 8
        ? 'Пароль має бути від 8 символів.'
        : '';
    if (msg.textContent) return;
    btns.forEach((b) => (b.disabled = true));
    try {
      if (isNew) await auth.createUserWithEmailAndPassword(mail(login), pass);
      else await auth.signInWithEmailAndPassword(mail(login), pass);
      f.reset();
      dlg.close();
    } catch (x) {
      console.error(x);
      msg.textContent = ERR[x.code] || 'Не вдалося увійти. Спробуй ще раз.';
    }
    btns.forEach((b) => (b.disabled = false));
  };
}
