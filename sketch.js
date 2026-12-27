// Full update with fixes and features (final cleanup)
let allImageURLs = { normal: [], centered: [] };
let numImages = 0;
let isEmbedded = window.self !== window.top;

let scrollAmount = 0;
let targetScroll = 0;
let dragging = false;
let dragAmt = 0;
let sliderVisible = false;
let sliderHeight = 100;
let sliderAnim = 0;

let autoplay = false;
let centeredView = false;
let loading = true;
let loadingSpinnerAngle = 0;

let sliderOffset = 0;
let isDraggingSlider = false;
let lastDragX = 0;
let thumbWidth;
let lastScrollIndex = -1;

let showArrows = false;
let speedSlider;
let autoplaySpeed = 1;

let imageOrder = [];

function isMobileLayout() {
  return width < 600;
}

/* Edit, 26 Dec 2026: the sketch used to wait for all 202 photos at full size (about 2 GB once unpacked) before it drew anything.
   Now it opens on the first day. The small pictures (photos/s) come next and stand in for a day until its sharp photo is there;
   sharp photos (photos/m or photos/l, by the size of the window) are fetched around the day you are on and let go again further away. */
const NEAR = 3, KEEP = 8;
let smallImages = { normal: [], centered: [] };
let sharpImages = { normal: [], centered: [] };

function preload() {
  loadJSON("images.json", (data) => { allImageURLs = data; imageOrder = data.normal.slice(); });
}

function viewName() { return centeredView ? "centered" : "normal"; }
function sharpFolder() { return height * pixelDensity() > 1150 ? "l" : "m"; }

function fetchPhoto(store, view, i, folder, after) {
  if (store[view][i] !== undefined) return;
  store[view][i] = null;                                  // asked for
  unpack("photos/" + folder + "/" + allImageURLs[view][i], folder === "s").then(
    (img) => { if (store[view][i] === null) { store[view][i] = img; arrived++; } else img.close(); if (after) after(); },
    () => { setTimeout(() => { if (store[view][i] === null) delete store[view][i]; }, 3000); if (after) after(); });   // try again later
}

// Unpacked beside the page and not on it, and already at the size it is shown, so turning to a new day does not hold the picture up
let arrived = 0;
async function unpack(url, small) {
  const answer = await fetch(url); if (!answer.ok) throw new Error(url);
  const whole = await createImageBitmap(await answer.blob()); if (small) return whole;
  const fit = getFittedSize(whole), w = Math.round(fit.w * pixelDensity()), h = Math.round(fit.h * pixelDensity());
  if (w >= whole.width) return whole;
  const img = await createImageBitmap(whole, { resizeWidth: w, resizeHeight: h, resizeQuality: "high" }); whole.close(); return img;
}

function fetchSmall(view) {                               // a few at a time, in order
  let next = 0, total = allImageURLs[view].length;
  const more = () => { while (next < total && smallImages[view][next] !== undefined) next++; if (next < total) fetchPhoto(smallImages, view, next++, "s", more); };
  for (let k = 0; k < 6; k++) more();
}

let smallAsked = {};
function fetchAround(at) {
  let view = viewName(), total = allImageURLs[view].length, list = sharpImages[view];
  let first = list[at] || (at + 1 < total && list[at + 1]);
  fetchPhoto(sharpImages, view, at, sharpFolder());
  if (at + 1 < total) fetchPhoto(sharpImages, view, at + 1, sharpFolder());
  if (first) for (let d = 2; d <= NEAR; d++) {
    if (at + d < total) fetchPhoto(sharpImages, view, at + d, sharpFolder());
    if (at - d + 1 >= 0) fetchPhoto(sharpImages, view, at - d + 1, sharpFolder());
  }
  if (first && !smallAsked[view]) { smallAsked[view] = true; fetchSmall(view); }
  for (let v in sharpImages) for (let k in sharpImages[v]) if (v !== view || Math.abs(k - at) > KEEP) { if (sharpImages[v][k]) sharpImages[v][k].close(); delete sharpImages[v][k]; }
}

function photo(i) { return sharpImages[viewName()][i] || smallImages[viewName()][i]; }

function setup() {
  frameRate(240);
  createCanvas(windowWidth, windowHeight);
  background(0);
  textFont("Helvetica");
  createSpeedSlider();
}

function positionSpeedSlider() {
  if (isMobileLayout()) {
    let sliderWidth = 120;
    speedSlider.style("width", sliderWidth + "px");
    speedSlider.position(width - sliderWidth - 20, 10); // right aligned, 10px from top-right
  } else {
    speedSlider.style("width", "120px");
    speedSlider.position(20, height - 40); // bottom left for desktop
  }
}

function createSpeedSlider() {
  speedSlider = createSlider(0.1, 3, 1, 0.1);
  speedSlider.style("width", "120px");
  speedSlider.input(() => autoplaySpeed = speedSlider.value());
  positionSpeedSlider();
  speedSlider.hide();
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  sharpImages = { normal: [], centered: [] };             // they were made for the old size
  positionSpeedSlider();
}

function getAutoplaySpeed() {
  let base = centeredView ? 0.02 : 0.02; // same speed for both modes
  return base * autoplaySpeed;
}
function getActiveImages() { return allImageURLs[viewName()]; }

let lastPicture = "";
function draw() {
  // edit, 26 Dec 2026: drawn as often as the screen can show (p5 stops at 60 a second by itself); the speeds are per 1/60 s, as they were
  const step = min(deltaTime, 50) * 60 / 1000, ease = 1 - pow(0.9, step);
  let activeImages = getActiveImages();
  numImages = activeImages.length;
  fetchAround(constrain(floor(scrollAmount), 0, numImages - 1));
  if (loading) {
    if (photo(0)) loading = false;
    else { background(0); drawLoadingSpinner(); return; }
  }

  if (autoplay) {
    scrollAmount += getAutoplaySpeed() * step;
    if (scrollAmount >= numImages - 1) scrollAmount = 0;
    targetScroll = scrollAmount;
  } else if (!dragging) {
    scrollAmount = lerp(scrollAmount, targetScroll, ease);
  } else {
    scrollAmount = constrain(scrollAmount, 0, numImages - 1);
  }

  sliderAnim = lerp(sliderAnim, sliderVisible ? 1 : 0, ease);

  let indexA = floor(scrollAmount);
  let indexB = min(indexA + 1, numImages - 1);
  let lerpAmt = dragging ? dragAmt : scrollAmount - indexA;

  let imgA = photo(indexA);
  let imgB = photo(indexB);

  // Edit, 26 Dec 2026: when nothing has changed since the last frame, the picture that stands there stays
  let picture = [scrollAmount.toFixed(4), lerpAmt.toFixed(4), sliderAnim.toFixed(3), sliderOffset, showArrows, autoplay, centeredView, sliderVisible, arrived, width, height].join();
  if (imgA && picture === lastPicture) return;
  lastPicture = picture;
  background(0);

  if (imgA && imgB) {
    drawImageFitted(imgA);
    let size = getFittedSize(imgB);
    if (lerpAmt > 0) drawingContext.drawImage(imgB, 0, 0, imgB.width * lerpAmt, imgB.height, (width - size.w) / 2, (height - size.h) / 2, size.w * lerpAmt, size.h);

    let wipeX = (width / 2 - size.w / 2) + size.w * lerpAmt;
    stroke(255);
    strokeWeight(1);
    line(wipeX, (height - size.h) / 2, wipeX, (height + size.h) / 2);
    noStroke();
    fill(255);
    ellipse(wipeX, height / 2, 8, 8);
  } else if (imgA) drawImageFitted(imgA);
  else drawLoadingSpinner();
  drawSlider(getActiveImages()); // draw the horizontal menu
  drawSliderTab();               // draw the pull tab

  noStroke();
  fill(255, 180);
  textSize(width < 500 ? 14 : 20);
  textAlign(CENTER, BOTTOM);
  text(`Day ${round(scrollAmount) + 1}`, width / 2, height - (sliderAnim * sliderHeight + 50));


  drawBottomButtons();
  autoScrollThumbBar();

  if (showArrows) {
    noStroke();
    fill(255, 180);
    textSize(40);
    textAlign(LEFT, CENTER);
    text("❮", 20, height / 2);
    textAlign(RIGHT, CENTER);
    text("❯", width - 20, height / 2);
  }
}


function drawLoadingSpinner() {
  push();
  translate(width / 2, height / 2);
  noFill();
  stroke(255);
  strokeWeight(4);
  rotate(loadingSpinnerAngle);
  arc(0, 0, 40, 40, 0, PI * 1.5);
  pop();
  loadingSpinnerAngle += 0.1;
}

function drawImageFitted(img) {
  let { w, h } = getFittedSize(img);
  drawingContext.drawImage(img, (width - w) / 2, (height - h) / 2, w, h);
}

function getFittedSize(img) {
  let imgAspect = img.width / img.height;
  let canvasAspect = width / height;
  let w, h;

  if (imgAspect > canvasAspect) {
    w = width;
    h = width / imgAspect;
  } else {
    h = height;
    w = height * imgAspect;
  }
  return { w, h };
}

function autoScrollThumbBar() {
  let currentIndex = floor(scrollAmount);
  if (currentIndex !== lastScrollIndex && thumbWidth && sliderAnim > 0.01) {
    sliderOffset = -(thumbWidth + 10) * currentIndex + width / 3;
    lastScrollIndex = currentIndex;
  }
}


function mouseWheel(event) {
  if (!dragging && !autoplay) {
    targetScroll += event.delta * 0.01;
    targetScroll = constrain(targetScroll, 0, numImages - 1);
  }
}

// Edit, 26 Dec 2026: the hand over what can be clicked (same places as mousePressed)
function overButton() {
  let mob = isMobileLayout(), tabY = mob ? height - 80 : height - sliderAnim * sliderHeight - 19;
  if (showArrows && abs(mouseY - height / 2) < 40 && (mouseX < 60 || mouseX > width - 60)) return true;
  if (abs(mouseX - width / 2) < 60 && mouseY > tabY && mouseY < tabY + 20) return true;
  let x = mouseX - (mob ? 10 : width - 168), y = mouseY - (mob ? 10 : height - sliderAnim * sliderHeight - 42);
  return y > 0 && y < 32 && x > 0 && x < 42 * (isEmbedded ? 3 : 4) && x % 42 < 32;
}
function mouseMoved() { if (window.handCursor) document.querySelector("canvas").style.cursor = overButton() ? window.handCursor : ""; }

function mousePressed() {
  let tabW = 120;
  let tabH = 20;
  let tabX = width / 2 - tabW / 2;
  let isMobile = isMobileLayout();
  let tabY = isMobile ? height - 80 : height - sliderAnim * sliderHeight - tabH + 1;
  // --- 1. First check for arrow click (take priority and block everything else)
  if (showArrows && mouseY > height / 2 - 40 && mouseY < height / 2 + 40) {
    if (mouseX < 60) {
      targetScroll = constrain(targetScroll - 1, 0, numImages - 1);
      dragging = false;
      return;
    }
    if (mouseX > width - 60) {
      targetScroll = constrain(targetScroll + 1, 0, numImages - 1);
      dragging = false;
      return;
    }
  }

  // --- 2. Toggle slider tab
  if (mouseX > tabX && mouseX < tabX + tabW && mouseY > tabY && mouseY < tabY + tabH) {
    sliderVisible = !sliderVisible;

    if (sliderVisible) {
      // Temporarily force sliderAnim full to allow drawing and sizing
      sliderAnim = 1;
      drawSlider(getActiveImages()); // Force layout for thumbWidth
      thumbWidth = min(60, width / 8);
      autoScrollThumbBar(); // Safe to call now
    }

    return;
  }

  // --- 3. Bottom buttons (arrow, autoplay, centered)
  let size = 32;
  let gap = 10;
let startX = isMobile ? 10 : width - (size * 4 + gap * 4);
let y = isMobile ? 10 : height - sliderAnim * sliderHeight - size - 10;

  let arrowX = startX;
  let playX = arrowX + size + gap;
  let centerX = playX + size + gap;
  let fullscreenX = centerX + size + gap;

  if (mouseX > arrowX && mouseX < arrowX + size && mouseY > y && mouseY < y + size) {
    showArrows = !showArrows;
    return;
  }
  if (mouseX > playX && mouseX < playX + size && mouseY > y && mouseY < y + size) {
    autoplay = !autoplay;
    return;
  }
  if (mouseX > centerX && mouseX < centerX + size && mouseY > y && mouseY < y + size) {
    centeredView = !centeredView;
    scrollAmount = targetScroll = 0;
    return;
  }

if (!isEmbedded) {
  if (mouseX > fullscreenX && mouseX < fullscreenX + size && mouseY > y && mouseY < y + size) {
    let fsEl = document.documentElement;
    if (!document.fullscreenElement) {
      fsEl.requestFullscreen().catch(err => {
        console.error(`Error attempting to enable full-screen mode: ${err.message}`);
      });
    } else {
      document.exitFullscreen();
    }
    return;
  }
}


  // --- 4. Begin dragging slider if clicked inside slider area
  if (sliderVisible && mouseY > height - sliderAnim * sliderHeight) {
    isDraggingSlider = true;
    lastDragX = mouseX;
    return;
  }

  // --- 5. Begin image drag (only if not in UI zones)
  if (mouseY < height - sliderAnim * sliderHeight - 40 && mouseY > 40) {
    dragging = true;
    updateDragAmt(mouseX);
  }
}


function mouseDragged() {
  if (dragging) updateDragAmt(mouseX);
  if (isDraggingSlider) {
    let dx = mouseX - lastDragX;
    sliderOffset += dx;
    lastDragX = mouseX;
  }
}

function mouseReleased() {
  if (dragging) {
    dragging = false;
    targetScroll = floor(scrollAmount) + dragAmt;
  }
  if (isDraggingSlider) isDraggingSlider = false;
}

function updateDragAmt(x) {
  dragAmt = constrain(x / width, 0, 1);
}

function drawSlider(imgList) {
  if (sliderAnim > 0.01) {
    noStroke();
    fill(0, 230);
    rect(0, height - sliderAnim * sliderHeight, width, sliderAnim * sliderHeight);

    thumbWidth = min(60, width / 8);
    let margin = 10;
    let x = margin + sliderOffset;
    for (let i = 0; i < imgList.length; i++) {
      let y = height - sliderAnim * sliderHeight + 10;
      if (x > width) break;
      if (x + thumbWidth < 0) { x += thumbWidth + margin; continue; }
      let img = smallImages[viewName()][i];
      let thumbH = thumbWidth * (img ? img.height / img.width : 4 / 3);
      if (img) drawingContext.drawImage(img, x, y, thumbWidth, thumbH);

      if (i === round(scrollAmount)) {
        stroke(255);
        strokeWeight(2);
        noFill();
        rect(x - 2, y - 2, thumbWidth + 4, thumbH + 4, 6);
      }
      x += thumbWidth + margin;
    }
  }
}

function drawSliderTab() {
  let tabW = 120;
  let tabH = 20;
  let tabX = width / 2 - tabW / 2;
  let tabY = height - sliderAnim * sliderHeight - tabH + 1;

  push();
  translate(tabX, tabY);
  noStroke();
  fill(0, 180);
  beginShape();
  vertex(0, tabH);
  vertex(0, 6);
  quadraticVertex(0, 0, 6, 0);
  vertex(tabW - 6, 0);
  quadraticVertex(tabW, 0, tabW, 6);
  vertex(tabW, tabH);
  endShape(CLOSE);

  fill(255);
  textSize(14);
  textAlign(CENTER, CENTER);
  text(sliderVisible ? "▼" : "▲", tabW / 2, tabH / 2);
  pop();
}

function drawBottomButtons() {
  let size = 32;
  let gap = 10;
let isMobile = isMobileLayout();
let startX = isMobile ? 10 : width - (size * 4 + gap * 4);
let y = isMobile ? 10 : height - sliderAnim * sliderHeight - size - 10;

  // Arrows toggle button
  let arrowX = startX;
  fill(showArrows ? color(0, 255, 255) : color(0, 180));
  stroke(255);
  strokeWeight(1);
  rect(arrowX, y, size, size, 6);
  noStroke();
  fill(255);
  textAlign(CENTER, CENTER);
  textSize(12);
  text("⇄", arrowX + size / 2, y + size / 2);
  textSize(10);
  text("Arrows", arrowX + size / 2, y - 8);

  // Autoplay button
  let playX = arrowX + size + gap;
  fill(0, 180);
  stroke(255);
  strokeWeight(1);
  rect(playX, y, size, size, 6);
  noStroke();
  fill(255);
  textAlign(CENTER, CENTER);
  textSize(16);
  text(autoplay ? "■" : "▶", playX + size / 2, y + size / 2);
  textSize(10);
  text("Play", playX + size / 2, y - 8);

  // Centered view toggle
  let centerX = playX + size + gap;
  fill(centeredView ? color(0, 255, 255) : color(0, 180));
  stroke(255);
  strokeWeight(1);
  rect(centerX, y, size, size, 6);
  noStroke();
  fill(255);
  textAlign(CENTER, CENTER);
  textSize(12);
  text("C", centerX + size / 2, y + size / 2);
  textSize(10);
  text("Centered", centerX + size / 2, y - 8);

  // Show/hide speed slider
  if (autoplay) {
    speedSlider.show();
  } else {
    speedSlider.hide();
  }
if (!isEmbedded) {
  let fsX = centerX + size + gap;
  fill(0, 180);
  stroke(255);
  strokeWeight(1);
  rect(fsX, y, size, size, 6); 
  noStroke();
  fill(255);
  textAlign(CENTER, CENTER);
  textSize(14);
  text("⛶", fsX + size / 2, y + size / 2); 
  textSize(10);
  text("Full", fsX + size / 2, y - 8);
}
}


function keyPressed() {
  if (key === "c" || key === "C") centeredView = !centeredView;

  if (keyCode === 122) { // F11 key
    let fsEl = document.documentElement;
    if (!document.fullscreenElement) {
      fsEl.requestFullscreen().catch(err => {
        console.error(`Error enabling full-screen mode: ${err.message}`);
      });
    } else {
      document.exitFullscreen();
    }
    return false; // prevent default F11 behavior
  }
}

function touchStarted() {
  mousePressed();
  return false;
}

function touchMoved() {
  mouseDragged();
  return false;
}

function touchEnded() {
  mouseReleased();
  return false;
}





