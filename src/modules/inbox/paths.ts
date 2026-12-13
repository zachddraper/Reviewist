/** Addresses shared by the PC and the page. Holds nothing that needs Node or the browser. */

/** The notes of this app, through the gateway on the app's own address. */
export const appApi = "/__reviewist/api/inbox/";
/** Opens a page of the app with a note's mark on it: `/__reviewist/show/FB-000042`. */
export const showPath = "/__reviewist/show/";
/** Where the show page leaves the note's ID for the overlay, in the tab's session storage. */
export const showKey = "reviewist.show";
/** Header every Reviewist request carries; a page on another site can't send it unasked. */
export const requestHeader = "x-reviewist";
