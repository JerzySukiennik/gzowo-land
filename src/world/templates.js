// Gzowo Land: structure templates (rooms + their doors and windows), coordinates in meters on a 0.5 m grid
const R = (x, z, w, d, floor, wall, extra = {}) => ({ x, z, w, d, h: 2.6, floor: { m: floor }, wall: { m: 'paint', c: wall }, out: { m: 'plaster', c: '#f6f1e9' }, ...extra });
const O = (t, x, z, axis) => ({ t, p: [x, 0.12, z], r: axis === 'z' ? Math.PI / 2 : 0 });

export const TEMPLATES = {
  room: {
    name: 'Room', icon: 'room',
    rooms: [R(0, 0, 4.5, 4, 'laminate', '#efe7db')],
    items: [O('win_std', 2.25, 0, 'x'), O('win_std', 0, 2, 'z'), O('door_std', 4.5, 3, 'z')],
  },
  studio: {
    name: 'Studio', icon: 'room',
    rooms: [R(0, 0, 6, 4.5, 'herring', '#ece3d3'), R(6, 0, 2.5, 2.5, 'sqtile', '#dfe7e4')],
    items: [O('win_wide', 3, 0, 'x'), O('win_std', 0, 2.25, 'z'), O('door_std', 6, 1.25, 'z'), O('door_std', 4.5, 4.5, 'x'), O('win_small', 8.5, 1.25, 'z')],
  },
  apartment: {
    name: 'Apartment', icon: 'building',
    rooms: [
      R(0, 0, 5, 4.5, 'herring', '#efe6d8'),
      R(5, 0, 3.5, 4.5, 'terrazzo', '#e8e2d6'),
      R(0, 4.5, 4, 3.5, 'laminate', '#e6ddd4'),
      R(4, 4.5, 2.5, 3.5, 'sqtile', '#dde6e3'),
      R(6.5, 4.5, 2, 3.5, 'herring', '#efe6d8'),
    ],
    items: [
      O('win_wide', 2.5, 0, 'x'), O('win_std', 6.75, 0, 'x'), O('win_std', 0, 2.25, 'z'), O('win_std', 0, 6.25, 'z'),
      O('opening_wide', 5, 2.25, 'z'), O('door_std', 2, 4.5, 'x'), O('door_std', 6.5, 6.25, 'z'), O('arch', 7.5, 4.5, 'x'),
      O('door_std', 8.5, 6.25, 'z'), O('win_small', 5.25, 8, 'x'),
    ],
  },
  house: {
    name: 'House', icon: 'home',
    rooms: [
      R(0, 0, 6, 5, 'laminate', '#efe7da'),
      R(6, 0, 4, 5, 'terracotta', '#ede3d2'),
      R(0, 5, 4.5, 4, 'herring', '#e4dccf'),
      R(4.5, 5, 2.5, 4, 'sqtile', '#dfe8e5'),
      R(7, 5, 3, 4, 'parquet', '#ebe2d4'),
      R(0, -3, 6, 3, 'deck', '#ffffff', { open: true }),
      R(6, -3, 4, 3, 'lawn', '#ffffff', { open: true }),
    ],
    items: [
      O('door_double', 3, 0, 'x'), O('win_tall', 1, 0, 'x'), O('win_tall', 5, 0, 'x'), O('win_wide', 8, 0, 'x'),
      O('win_std', 0, 2.5, 'z'), O('win_std', 0, 7, 'z'), O('win_std', 10, 2.5, 'z'), O('win_std', 10, 7, 'z'),
      O('opening_wide', 6, 2.5, 'z'), O('door_std', 2.25, 5, 'x'), O('door_std', 5.25, 5, 'x'), O('door_std', 8.5, 5, 'x'),
      O('win_small', 5.75, 9, 'x'), O('win_std', 8.5, 9, 'x'),
    ],
  },
  terrace: {
    name: 'Terrace', icon: 'floor',
    rooms: [R(0, 0, 4, 3, 'deck', '#ffffff', { open: true })],
    items: [],
  },
  garden: {
    name: 'Garden', icon: 'outdoor',
    rooms: [R(0, 0, 5, 4, 'lawn', '#ffffff', { open: true })],
    items: [],
  },
  patio: {
    name: 'Patio', icon: 'floor',
    rooms: [R(0, 0, 4, 4, 'patio', '#ffffff', { open: true })],
    items: [],
  },
};

export const ROOM_SIZES = [[3, 3], [4, 3.5], [4.5, 4], [6, 4.5], [8, 5], [2, 2.5]];
