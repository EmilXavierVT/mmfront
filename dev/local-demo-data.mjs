export const LOCAL_ADMIN_EMAIL = 'admin@local.test';
export const LOCAL_ADMIN_PASSWORD = 'LocalAdmin123!';

export function createDemoData(now = new Date()) {
  function date(offset, time = '00:00') {
    const value = new Date(now);
    value.setDate(value.getDate() + offset);
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}T${time}:00`;
  }
  const users = [
    { id: 1, tenantId: 1, email: LOCAL_ADMIN_EMAIL, firstName: 'Local', lastName: 'Admin', zipCode: 2300, roles: ['USER', 'ADMIN', 'CLEANING_MANAGER', 'EMPLOYEE', 'CLEANING_STAFF'] },
    { id: 2, tenantId: 1, email: 'maja@example.test', firstName: 'Maja', lastName: 'Larsen', zipCode: 2300, roles: ['USER', 'CLEANING_CLIENT', 'SUBSCRIBER'] },
    { id: 3, tenantId: 1, email: 'noah@example.test', firstName: 'Noah', lastName: 'Jensen', roles: ['USER', 'EMPLOYEE', 'CLEANING_STAFF'] },
    { id: 4, tenantId: 1, email: 'freja@example.test', firstName: 'Freja', lastName: 'Nielsen', roles: ['USER'] },
  ];
  const products = [
    { id: '1001', economicProductNumber: '1001', name: 'Seasonal sharing menu', description: 'Roasted vegetables, seasonal sides and fresh bread.', price: 295, type: 2, economicProductGroupNumber: 1, economicProductGroupName: 'Catering', economicLastUpdated: date(-1) },
    { id: '1002', economicProductNumber: '1002', name: 'Morning buffet', description: 'Breakfast for a relaxed start to the day.', price: 95, type: 2, economicProductGroupNumber: 1, economicProductGroupName: 'Catering', economicLastUpdated: date(-1) },
    { id: '1003', economicProductNumber: '1003', name: 'Seasonal dessert', description: 'A sweet finish with berries and cream.', price: 65, type: 4, economicProductGroupNumber: 1, economicProductGroupName: 'Catering', economicLastUpdated: date(-1) },
    { id: '2001', economicProductNumber: '2001', name: 'Home cleaning', description: 'Regular home cleaning, per hour.', price: 400, type: 42, economicProductGroupNumber: 5, economicProductGroupName: 'Cleaning', economicLastUpdated: date(-1) },
  ];
  const customers = [
    { customerNumber: 1001, name: 'Harbour House', email: 'harbour@example.test', address: 'Eksempelvej 10', zip: '2300', city: 'København', country: 'Danmark', customerGroup: { customerGroupNumber: 5, name: 'Cleaning' }, balance: 0 },
    { customerNumber: 1002, name: 'Studio Nord', email: 'studio@example.test', address: 'Eksempelvej 20', zip: '2200', city: 'København', country: 'Danmark', customerGroup: { customerGroupNumber: 5, name: 'Cleaning' }, balance: 800 },
    { customerNumber: 1003, name: 'Ungdomsøen Event', email: 'island@example.test', country: 'Danmark', customerGroup: { customerGroupNumber: 1, name: 'Catering' }, balance: 0 },
  ];
  const requests = [
    { id: 101, userId: 4, userDTO: users[3], type: 1, status: 1, location: 'Studio Nord · Winter lunch', startDate: date(3, '12:00'), endDate: date(3, '15:00'), allergies: 'One vegetarian guest', productInRequests: [{ id: 501, amount: 18, productDTO: products[0] }] },
    { id: 102, userId: 4, userDTO: users[3], type: 1, status: 1, location: 'Harbour House · Team dinner', startDate: date(6, '18:30'), endDate: date(6, '22:00'), allergies: 'No nuts', productInRequests: [{ id: 502, amount: 24, productDTO: products[0] }, { id: 503, amount: 24, productDTO: products[2] }] },
    { id: 103, userId: 2, userDTO: users[1], type: 1, status: 2, location: 'Harbour House · Evening gathering', startDate: date(0, '18:30'), endDate: date(1, '23:00'), productInRequests: [{ id: 504, amount: 12, productDTO: products[0] }] },
    { id: 104, userId: 4, userDTO: users[3], type: 1, status: 2, location: 'Studio Nord · Breakfast meeting', startDate: date(2, '08:30'), endDate: date(2, '11:00'), productInRequests: [{ id: 505, amount: 16, productDTO: products[1] }] },
    { id: 105, userId: 2, userDTO: users[1], type: 1, status: 6, location: 'Harbour House · Autumn dinner', startDate: date(-7, '18:00'), endDate: date(-7, '22:00'), productInRequests: [{ id: 506, amount: 20, productDTO: products[0] }] },
  ];
  const appointments = [
    { id: 10, cleaningClientId: 2, cleaningStaffId: 1, economicCustomerNumber: 1001, economicCustomerName: 'Harbour House', projectId: 1, projectName: 'Harbour House weekly clean', appointmentTime: date(0, '09:00'), durationMinutes: 120, vacation: false, tasks: [{ id: 1, title: 'Kitchen and bathrooms', completed: false }] },
    { id: 11, cleaningClientId: 2, cleaningStaffId: 3, economicCustomerNumber: 1002, economicCustomerName: 'Studio Nord', projectId: 2, projectName: 'Studio Nord office clean', appointmentTime: date(0, '13:00'), durationMinutes: 90, vacation: false, tasks: [{ id: 2, title: 'Desks and floors', completed: false }] },
    { id: 12, cleaningClientId: 2, cleaningStaffId: 1, economicCustomerNumber: 1001, economicCustomerName: 'Harbour House', projectId: 1, projectName: 'Harbour House weekly clean', appointmentTime: date(2, '10:00'), durationMinutes: 120, vacation: false, tasks: [] },
  ];
  for (const request of requests) {
    request.statusDTO = { id: request.status, name: { 1: 'New', 2: 'Accepted', 6: 'History' }[request.status] };
  }
  const bookings = [{
    id: 91, customerName: 'Ungdomsøen · Weekend retreat', eventDate: date(0).slice(0, 10), startDateTime: date(0, '10:00'), endDateTime: date(1, '16:00'), orderDate: date(-4).slice(0, 10), location: 'Raket', orderedByName: 'Freja Nielsen', orderedByEmail: 'freja@example.test', notes: 'Meet the group at the harbour.', snackTrayCount: 2,
    items: [{ id: 901, productNumber: '1001', productName: products[0].name, guestCount: 25, servingDateTime: date(0, '18:00'), servingTime: '18:00:00', room: 'Raket', menu: 'Seasonal vegetarian dinner' }, { id: 902, productNumber: '1002', productName: products[1].name, guestCount: 25, servingDateTime: date(1, '08:30'), servingTime: '08:30:00', room: 'Raket', menu: 'Breakfast buffet' }],
  }];
  const lists = Object.fromEntries(customers.slice(0, 2).map((customer, index) => [`economic:${customer.customerNumber}`, {
    id: index + 1, version: 1, title: `${customer.name} cleaning list`, notes: 'Sample care notes: supplies are in the hall cupboard.', customerName: customer.name,
    sections: [{ title: 'Kitchen', tasks: ['Wipe the worktops', 'Clean the sink'] }, { title: 'Bathroom', tasks: ['Clean the shower', 'Mop the floor'] }],
  }]));
  return {
    users, products, customers, requests, appointments, bookings, lists, checklists: {}, bookingHistory: {},
    worklogs: [{ id: 30, userId: 1, startTime: date(-1, '09:00'), endTime: date(-1, '12:30') }],
    subscriptions: [{ id: 1, userId: 2, cleaningClientId: 2, visitsPerMonth: 4, vacationLimit: 4 }],
  };
}
