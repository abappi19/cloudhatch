// The API's name rules, with the message each form shows.
export const NAME = { pattern: /^[a-z][a-z0-9-]{0,62}$/, message: 'Use lowercase letters, digits and -, starting with a letter, up to 63 characters.' }
export const CIDR = { pattern: /^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/, message: 'Use a block such as 10.0.0.0/16.' }
export const IPV4 = { pattern: /^(\d{1,3}\.){3}\d{1,3}$/, message: 'Use an IPv4 address such as 203.0.113.10.' }
