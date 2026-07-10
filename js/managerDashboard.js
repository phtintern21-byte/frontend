document.addEventListener('DOMContentLoaded', function() {
    const createDriveForm = document.getElementById('create-drive-form');
    const drivesTableBody = document.getElementById('drives-table-body');

    // Fetch and display existing drives on page load
    fetchAndDisplayDrives();

    // Handle form submission for creating a new drive
    createDriveForm.addEventListener('submit', function(event) {
        event.preventDefault();

        const coordinatorsValue = document.getElementById('coordinators').value;
        const coordinatorsArray = coordinatorsValue ? coordinatorsValue.split(',').map(name => name.trim()) : [];

        const driveData = {
            manager_name: document.getElementById('manager-name').value,
            initiator_name: document.getElementById('initiator-name').value,
            location: document.getElementById('location').value,
            start_date: document.getElementById('start-date').value,
            end_date: document.getElementById('end-date').value,
            blood_units_collected: parseInt(document.getElementById('blood-units-collected').value, 10),
            team_size: parseInt(document.getElementById('team-size').value, 10),
            coordinators: coordinatorsArray,
        };

        fetch('/api/drives', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(driveData),
        })
        .then(response => {
            if (!response.ok) {
                throw new Error('Failed to create drive');
            }
            return response.json();
        })
        .then(() => {
            // Clear the form and refresh the list of drives
            createDriveForm.reset();
            fetchAndDisplayDrives();
        })
        .catch(error => {
            console.error('Error creating drive:', error);
            alert('Could not create the drive. Please try again.');
        });
    });

    // Function to fetch drives and populate the table
    function fetchAndDisplayDrives() {
        fetch('/api/drives')
            .then(response => response.json())
            .then(drives => {
                // Clear existing table data
                drivesTableBody.innerHTML = '';

                if (drives.length === 0) {
                    drivesTableBody.innerHTML = '<tr><td colspan="8">No blood drives found.</td></tr>';
                    return;
                }

                drives.forEach(drive => {
                    const row = document.createElement('tr');
                    const dateRange = `${new Date(drive.start_date).toLocaleDateString()} - ${new Date(drive.end_date).toLocaleDateString()}`;
                    const coordinatorsList = drive.coordinators.join(', ');

                    row.innerHTML = `
                        <td>${drive.manager_name}</td>
                        <td>${drive.initiator_name}</td>
                        <td>${drive.location}</td>
                        <td>${dateRange}</td>
                        <td>${drive.blood_units_collected}</td>
                        <td>${drive.team_size}</td>
                        <td>${coordinatorsList}</td>
                        <td><span class="status status-${drive.status.toLowerCase()}">${drive.status}</span></td>
                    `;
                    drivesTableBody.appendChild(row);
                });
            })
            .catch(error => {
                console.error('Error fetching drives:', error);
                drivesTableBody.innerHTML = '<tr><td colspan="8">Error loading drives.</td></tr>';
            });
    }

    // Fetch and display manager stats
    function fetchManagerStats() {
        fetch('/api/manager/stats')
            .then(response => {
                if (!response.ok) {
                    throw new Error('Network response was not ok');
                }
                return response.json();
            })
            .then(data => {
                document.getElementById('total-users').textContent = data.total_users;
                document.getElementById('total-donations').textContent = data.total_blood_units;
                document.getElementById('blood-requests').textContent = data.total_requests;
            })
            .catch(error => {
                console.error('There was a problem with the fetch operation:', error);
                // Optionally, display an error message on the dashboard
                document.getElementById('overview').innerHTML = '<p>Error loading stats. Please try again later.</p>';
            });
    }

    fetchManagerStats();
});
