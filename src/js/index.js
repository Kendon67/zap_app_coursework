
document.addEventListener('DOMContentLoaded', async () => {

    // offline functionality database and sw
    navigator.serviceWorker.register('sw.js');
    let offlineDB;
    const request = indexedDB.open('offline_sightingsDB', 1);

    request.onsuccess = (e) => {
        offlineDB = e.target.result;
        if (navigator.onLine) {
            uploadQueuedSightings();
        }
    };

    request.onerror = (e) => {
        console.log("error opening offline db");
    };

    request.onupgradeneeded = (e) => {
        const offlineDB = e.target.result;
        const objectStore = offlineDB.createObjectStore("queuedSightings", { keyPath: "client_uuid" });
    };

    // main page elements
    const sightingsContainer = document.querySelector('#sightings_container');
    const sightingsCount = document.getElementById('sightings_count');
    let sightingsArray = [];

    // gps and date variables for use in formdata
    let userLat;
    let userLong;
    let gpsAccuracy;

    const uploadFormContainer = document.getElementById("upload_form_container");
    const statusRadios = document.querySelectorAll('input[name="status"]');
    const mortalityLabel = document.getElementById('mortality_label');
    const mortalitySelection = document.getElementById('mortality_type');
    const uploadForm = document.getElementById('upload_form');
    const uploadBtn = document.getElementById('upload_btn');
    const closeFormBtn = document.getElementById('close_form_btn');

    // camera varaiables
    const width = 320;
    let height = 0;
    let streaming = false;
    let cameraFacing = 'environment';
    let selectedImage = null;

    const video = document.getElementById('video');
    const canvas = document.getElementById('canvas');
    const context = canvas.getContext('2d');

    const photoPicker = document.getElementById('photo_picker_container');
    const addImageBtn = document.getElementById('add_image_btn');
    const openCameraBtn = document.getElementById('open_camera_btn');
    const chooseImageBtn = document.getElementById('choose_image_btn');
    const imageInput = document.getElementById('image_input');
    const closePickerBtn = document.getElementById('close_picker_btn');

    const cameraContainer = document.getElementById('camera_container');
    const closeCameraBtn = document.getElementById('close_camera_btn');
    const captureBtn = document.getElementById('capture_btn');
    const retakePhotoBtn = document.getElementById('retake_photo_btn');
    const flipCameraBtn = document.getElementById('flip_camera_btn');
    const confirmPhotoBtn = document.getElementById('photo_confirm_btn');

    // query the API to fetch sightings from the db
    async function fetchSightings() {
        try {
            const response = await fetch('../api/api.php');
            if (!response.ok) {
                alert("Something Went Wrong. Please Try Again");
                throw new Error(`HTTP error status: ${response.status}`);
            } else if (response.status === 204) {
                sightingsArray = [];
                loadSightings();
                sightingsContainer.innerHTML = '<p id="no_sightings">No Sightings Found</p>';
                return;
            }

            const data = await response.json();
            sightingsArray = data.results;
            loadSightings();
        } catch (e) {
            console.error(e);
        }
    }

    // uses fetched data to create cards for display to the user
    async function loadSightings() {
        sightingsContainer.innerHTML = '';
        sightingsCount.textContent = sightingsArray.length +  " Recorded Sightings";

        sightingsArray.forEach(sighting => {
            const sightingsCard = document.createElement('div');
            sightingsCard.classList.add('card');
            const cardContent = document.createElement('div');
            cardContent.classList.add('card_content');

            cardContent.innerHTML = `
            <h3>${sighting.species}</h3>
            <p>Status: ${sighting.status}</p>
            <p>Date: ${sighting.date}</p>
            ${sighting.mortality_type ? `<p>Mortality: ${sighting.mortality_type}</p>` : ''}
            <p>Latitude: ${sighting.latitude}</p>
            <p>Longitude: ${sighting.longitude}</p>`;

            if (sighting.image_path) {
                const img = document.createElement('img');
                img.src = '../' + sighting.image_path;
                img.alt = `Photo of ${sighting.species}`;
                img.loading = 'lazy';
                sightingsCard.appendChild(img);
            }

            sightingsCard.appendChild(cardContent);
            sightingsContainer.appendChild(sightingsCard);
        });
    }

    // upload a new sighting to the db
    async function uploadSighting() {
        let storedSightings;
        try {
            const sightingData = new FormData(uploadForm);
            await getLocation();

            sightingData.append("latitude", userLat);
            sightingData.append("longitude", userLong);
            sightingData.append("gps_accuracy", gpsAccuracy);
            sightingData.append("client_uuid", crypto.randomUUID());
            sightingData.append("date", new Date().toISOString().split('T')[0]);

            if (selectedImage) {
                sightingData.append("image", selectedImage);
            }

            storedSightings = Object.fromEntries(sightingData.entries());
            const response = await sendSighting(sightingData);

            if (response.ok) {
                alert('Sighting Successfully Uploaded!');
                uploadForm.reset();
                clearFile();
                clearPhoto();
                uploadFormContainer.style.display = "none";
                await fetchSightings();
            } else {
                alert("Upload Attempt Failed, Please Try Again.");
            }
        } catch (e) {
            if (storedSightings && e.name === "NetworkError") {
                await addQueuedSightings(storedSightings);
                alert("Connectivity lost: upload has been stored.");
                uploadForm.reset();
                clearFile();
                clearPhoto();
                uploadFormContainer.style.display = 'none';
            } else {
                alert("Something Went Wrong. Please Try Again");
                console.error(e);
            }
        }
    }

    // perform api function to use in upload sighting
    async function sendSighting(sightingData) {
        return fetch('../api/api.php', {
            method: "POST",
            body: sightingData
        }).catch(e => {
            if (e instanceof TypeError) {
                const error = new Error("Network failure");
                error.name = "NetworkError";
                throw error;
            }
            throw e;
        });
    }

    async function getLocation() {
        return new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition((position) => {
                userLat = position.coords.latitude;
                userLong = position.coords.longitude;
                gpsAccuracy = position.coords.accuracy;
                resolve();
            },
                (err) => {
                    reject(err);
                }
            )
        }
        );
    }

    // ask user for camera permission and start stream feed
    async function startCamera() {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: cameraFacing },
                audio: false
            });

            video.srcObject = stream;
            await video.play();

        } catch (e) {
            console.error(e);

            const errors = {
                NotFoundError: "No camera was found.",
                NotAllowedError: "Camera access denied. Please enable camera in browser settings",
                NotReadableError: "Camera is currently being used by another app."
            };

            alert(errors[e.name] || "Camera couldn't start.")
            cameraContainer.style.display = 'none';
            photoPicker.style.display = 'flex';
        }
    };

    // check for all open camera streams then stop them
    function stopCamera() {
        const videoStream = video.srcObject;
        if (videoStream) {
            videoStream.getTracks().forEach(track => track.stop());
            video.srcObject = null;
        }
    };

    // capture user photo and display it on the HTML canvas
    function capturePhoto() {
        if (width && height && streaming) {
            clearFile();
            canvas.width = width;
            canvas.height = height;

            context.drawImage(video, 0, 0, width, height);

            video.style.display = 'none';
            canvas.style.display = 'block';
            captureBtn.style.display = 'none';
            retakePhotoBtn.style.display = 'block';
            confirmPhotoBtn.style.display = 'block';
        }
    };

    // clear data stored as the photo and reset page
    function clearPhoto() {
        context.clearRect(0, 0, canvas.width, canvas.height);

        canvas.style.display = 'none';
        video.style.display = 'block';

        captureBtn.style.display = 'block';
        retakePhotoBtn.style.display = 'none';
        confirmPhotoBtn.style.display = 'none';
    };

    function clearFile() {
        selectedImage = null;
        imageInput.value = '';
    };

    // retrieve all stored sightings and reconstruct for upload
    async function uploadQueuedSightings() {
        if (!offlineDB) {
            return;
        }

        const sightingObjects = await new Promise((resolve, reject) => {
            const objectStore = offlineDB.transaction("queuedSightings").objectStore("queuedSightings");
            const request = objectStore.getAll();

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });

        // iterate through indexdb objects, try to upload, if successful delete item else catch the network error
        for (const sightingObject of sightingObjects) {
            const formData = new FormData();
            Object.entries(sightingObject).forEach(([key, value]) => formData.append(key, value));
            try {
                const response = await sendSighting(formData);
                if (response.ok) {
                    await deleteQueuedSighting(sightingObject.client_uuid);
                } else {
                    alert("Upload Attempt Failed, Please Try Again.");
                    throw new Error("Upload Failed");
                }
            } catch (e) {
                if (e.name === "NetworkError") {
                    break;
                }
                console.error(e);
            }
        }
    };

    // add the queued sightings to the offline database
    function addQueuedSightings(sighting) {
        return new Promise((resolve, reject) => {
            if (!offlineDB) {
                reject(new Error("Offline Database Error: Not Open"));
                return;
            };

            const transaction = offlineDB.transaction(["queuedSightings"], "readwrite");
            const objectStore = transaction.objectStore("queuedSightings");
            objectStore.put(sighting);

            transaction.oncomplete = () => {
                resolve();
            }

            transaction.onerror = () => {
                reject(new Error("Offline Database Error: Transaction failed"));
            }

            transaction.onabort = () => {
                reject(new Error("Offline Database Error: Transaction Aborted"));
            }
        });
    };

    // deletes sighting from the offline queue
    function deleteQueuedSighting(cuuid) {
        return new Promise((resolve, reject) => {
            if (!offlineDB) {
                reject(new Error("Offline Database Error: Not Open"));
                return;
            };

            const transaction = offlineDB.transaction(["queuedSightings"], "readwrite");
            const objectStore = transaction.objectStore("queuedSightings");
            objectStore.delete(cuuid);

            transaction.oncomplete = () => {
                resolve();
            }

            transaction.onerror = () => {
                reject(new Error("Offline Database Error: Deletion failed"));
            }

            transaction.onabort = () => {
                reject(new Error("Offline Database Error: Transaction Aborted"));
            }
        });
    };

    //-------- Event Listeners --------//

    // open picker for image upload options
    addImageBtn.addEventListener('click', (e) => {
        e.preventDefault();
        photoPicker.style.display = 'flex';
    });

    chooseImageBtn.addEventListener('click', (e) => {
        e.preventDefault();
        clearFile();
        imageInput.click();
    });

    imageInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            clearPhoto();
            selectedImage = file;
        }
    });

    // open camera overlay and start camera
    openCameraBtn.addEventListener('click', (e) => {
        e.preventDefault();
        photoPicker.style.display = 'none';
        cameraContainer.style.display = 'flex';
        startCamera();
    });

    // stop camera stream and hide overlay
    closeCameraBtn.addEventListener('click', (e) => {
        e.preventDefault();
        clearPhoto();
        stopCamera();
        cameraContainer.style.display = 'none';
        photoPicker.style.display = 'flex';
    });

    captureBtn.addEventListener('click', (e) => {
        e.preventDefault();
        capturePhoto();
    });

    retakePhotoBtn.addEventListener('click', (e) => {
        e.preventDefault();
        clearPhoto();
    });

    flipCameraBtn.addEventListener('click', (e) => {
        e.preventDefault();
        stopCamera();
        cameraFacing = cameraFacing === 'environment' ? 'user' : 'environment';
        startCamera();
    });

    // save photo file for use in API 
    confirmPhotoBtn.addEventListener('click', (e) => {
        e.preventDefault();
        canvas.toBlob((blob) => {
            if (blob) {
                selectedImage = new File([blob], 'photo.jpg', {
                    type: 'image/jpeg'
                });

                stopCamera();
                cameraContainer.style.display = 'none';
            } else {
                alert("Photo Capture Failed. Please Try Again.");
            }
        }, 'image/jpeg');
    });

    // create streaming window and start camera
    video.addEventListener('canplay', () => {
        try {
            if (!streaming) {
                height = video.videoHeight / (video.videoWidth / width);

                video.setAttribute("width", width);
                video.setAttribute("height", height);
                canvas.setAttribute("width", width);
                canvas.setAttribute("height", height);
                streaming = true;
            };
        } catch (e) {
            alert("Camera Couldn't Start, Please Try Again.");
        }
    });

    closePickerBtn.addEventListener('click', (e) => {
        e.preventDefault();
        photoPicker.style.display = 'none';
    })

    // hide mortality type box if status set to alive
    statusRadios.forEach(radio => {
        radio.addEventListener("change", (e) => {
            if (e.target.value == "Alive") {
                mortalitySelection.style.display = 'none';
                mortalitySelection.value = '';
                mortalityLabel.style.display = 'none';
            } else if (e.target.value == "Dead") {
                mortalitySelection.style.display = 'flex';
                mortalitySelection.value = '';
                mortalityLabel.style.display = 'block';
            }
        });
    });

    uploadBtn.addEventListener("click", (e) => {
        e.preventDefault();
        uploadFormContainer.style.display = "flex";
    });

    uploadForm.addEventListener("submit", (e) => {
        e.preventDefault();
        console.log("submitted!");
        uploadSighting();
    });

    closeFormBtn.addEventListener("click", (e) => {
        e.preventDefault();
        uploadForm.reset();
        clearFile();
        clearPhoto();
        uploadFormContainer.style.display = 'none';
    });

    // store upload form data as an object in local storage
    window.addEventListener('pagehide', () => {
        const formFields = new FormData(uploadForm);
        formFields.delete(imageInput.name);
        const json = JSON.stringify(Object.fromEntries(formFields));
        localStorage.setItem('form', json);
    });

    // check for restored connectivity and upload any queued sightings
    window.addEventListener('online', async () => {
        try {
            await uploadQueuedSightings();
            alert("Connectivity Restored: Queued Sightings Uploaded.");
        } catch (e) {
            console.error("online sync error: ", e);
        }
    });

    window.addEventListener('offline', () => {
        alert("Connectivity Lost: Sightings will be uploaded when connectivity is restored.");
    });

    // load form from previous session if exists
    const json = localStorage.getItem('form')
    if (json) {
        const form = JSON.parse(json);

        Object.entries(form).forEach(([name, value]) => {
            const field = uploadForm.elements.namedItem(name)
            if (field) field.value = value;
        });

        mortalitySelection.style.display = form.status === 'Dead' ? 'flex' : 'none';
    };

    await fetchSightings();
});