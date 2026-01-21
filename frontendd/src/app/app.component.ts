import { Component } from '@angular/core';
import { HttpClient, HttpResponse } from '@angular/common/http';

interface UploadResponse {
  success: boolean;
  message?: string;
  error?: string;
  recordId?: string;
  sessionId?: string; // Keep for backward compatibility
  pagesProcessed?: number;
  extractionResults?: Array<{
    pageNumber: number;
    success: boolean;
    fieldsCount?: number;
    error?: string;
  }>;
  excelFile?: string;
}

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css']
})
export class AppComponent {
  selectedFile: File | null = null;
  loading = false;
  processing = false;
  uploadSuccess = false;
  errorMessage = '';
  successMessage = '';
  recordId: string | null = null;
  sessionId: string | null = null; // Keep for backward compatibility
  pagesProcessed = 0;
  extractionStatus = '';
  readonly progressLabels = ['Uploading', 'Converting', 'Extracting', 'Generating Excel'];
  activeStepIndex = -1;
  private stepTimers: number[] = [];

  private readonly API_BASE_URL = 'http://localhost:5000';

  constructor(private http: HttpClient) { }

  onFileChange(event: any) {
    const file = event.target.files[0];
    if (file) {
      if (this.processing) {
        // Prevent multiple uploads / file switching while processing
        return;
      }
      if (file.type !== 'application/pdf') {
        this.errorMessage = 'Please select a PDF file';
        this.selectedFile = null;
        return;
      }
      this.selectedFile = file;
      this.errorMessage = '';
      this.successMessage = '';
      this.uploadSuccess = false;
      this.recordId = null;
      this.sessionId = null;
    }
  }

  uploadAndExtract() {
    if (this.processing) return; // prevent double submit
    if (!this.selectedFile) {
      this.errorMessage = 'Please select a PDF file first';
      return;
    }

    this.loading = true;
    this.processing = true;
    this.errorMessage = '';
    this.successMessage = '';
    this.uploadSuccess = false;
    this.extractionStatus = 'Uploading PDF...';
    this.startStepProgression();

    const formData = new FormData();
    formData.append('file', this.selectedFile);

    this.http.post<UploadResponse>(`${this.API_BASE_URL}/upload`, formData, {
      observe: 'response' // Get full response including status
    })
      .subscribe({
        next: (httpResponse: HttpResponse<UploadResponse>) => {
          this.loading = false;
          this.processing = false;
          this.finishSteps();

          // Log full response for debugging
          console.log('Upload API Response:', {
            status: httpResponse.status,
            statusText: httpResponse.statusText,
            body: httpResponse.body,
            headers: httpResponse.headers
          });

          const response = httpResponse.body;

          // Treat HTTP 200 as success regardless of response body structure
          if (httpResponse.status === 200) {
            // Clear any previous error messages
            this.errorMessage = '';
            this.uploadSuccess = true;
            this.successMessage = 'PDF processed successfully. You can download the Excel now.';

            // Set recordId from response (prefer recordId, fallback to sessionId for backward compatibility)
            this.recordId = response?.recordId || response?.sessionId || null;
            this.pagesProcessed = response?.pagesProcessed || 0;

            // Build status message
            if (response?.extractionResults) {
              const successful = response.extractionResults.filter(r => r.success).length;
              const failed = response.extractionResults.filter(r => !r.success).length;
              this.extractionStatus = `Successfully processed ${successful} page(s)`;
              if (failed > 0) {
                this.extractionStatus += ` (${failed} page(s) failed)`;
              }
            } else {
              this.extractionStatus = response?.message || 'PDF processed successfully';
            }

            console.log('Upload successful:', {
              recordId: this.recordId,
              sessionId: this.sessionId,
              pagesProcessed: this.pagesProcessed,
              uploadSuccess: this.uploadSuccess
            });
          } else {
            // Non-200 status codes should not reach here, but handle just in case
            this.errorMessage = response?.error || `Unexpected status: ${httpResponse.status}`;
            this.extractionStatus = '';
            console.warn('Unexpected status in success callback:', httpResponse.status);
          }
        },
        error: (error) => {
          this.loading = false;
          this.processing = false;
          this.clearStepTimers();
          this.activeStepIndex = -1;

          // Log full error for debugging
          console.error('Upload error details:', {
            status: error.status,
            statusText: error.statusText,
            error: error.error,
            message: error.message,
            url: error.url,
            fullError: error
          });

          // Only show error message in error callback
          let errorMsg = 'Upload failed. ';

          if (error.status === 0) {
            errorMsg += 'Cannot connect to backend server. Please ensure the backend is running on http://localhost:5000';
          } else if (error.status === 400) {
            errorMsg += error.error?.error || 'Invalid request. Please check the file format.';
          } else if (error.status === 500) {
            errorMsg += error.error?.error || 'Server error occurred. Check backend logs for details.';
          } else if (error.error?.error) {
            errorMsg += error.error.error;
          } else if (error.message) {
            errorMsg += error.message;
          } else {
            errorMsg += 'Please check your connection and try again.';
          }

          this.errorMessage = errorMsg;
          this.successMessage = '';
          this.extractionStatus = '';
          this.uploadSuccess = false;
        }
      });
  }

  downloadExcel() {
    if (!this.recordId) {
      this.errorMessage = 'No record ID available. Please upload and process a PDF first.';
      return;
    }

    this.loading = true;
    this.errorMessage = '';

    const downloadUrl = `${this.API_BASE_URL}/download/${this.recordId}`;

    this.http.get(downloadUrl, {
      responseType: 'blob'
    }).subscribe({
      next: (blob) => {
        this.loading = false;
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `extracted_${this.recordId}.xlsx`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
      },
      error: (error) => {
        this.loading = false;
        // Handle blob error response
        if (error.error instanceof Blob) {
          error.error.text().then((text: string) => {
            try {
              const errorObj = JSON.parse(text);
              this.errorMessage = errorObj.error || 'Failed to download Excel file. Please ensure the PDF has been processed.';
            } catch {
              this.errorMessage = 'Failed to download Excel file. Please ensure the PDF has been processed.';
            }
          });
        } else {
          this.errorMessage = error.error?.error || 'Failed to download Excel file. Please ensure the PDF has been processed.';
        }
        console.error('Download error:', error);
      }
    });
  }

  reset() {
    this.selectedFile = null;
    this.uploadSuccess = false;
    this.errorMessage = '';
    this.successMessage = '';
    this.recordId = null;
    this.pagesProcessed = 0;
    this.extractionStatus = '';
    this.loading = false;
    this.processing = false;
    this.activeStepIndex = -1;
    this.clearStepTimers();
    // Reset file input
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    if (fileInput) {
      fileInput.value = '';
    }
  }

  getStepState(index: number): 'pending' | 'active' | 'done' {
    if (this.uploadSuccess && !this.processing) {
      return 'done';
    }
    if (this.activeStepIndex >= this.progressLabels.length) {
      return 'done';
    }
    if (index < this.activeStepIndex) {
      return 'done';
    }
    if (index === this.activeStepIndex) {
      return 'active';
    }
    return 'pending';
  }

  private startStepProgression() {
    this.clearStepTimers();
    this.activeStepIndex = 0;
    this.progressLabels.slice(1).forEach((_, idx) => {
      const timer = window.setTimeout(() => {
        if (this.processing) {
          this.activeStepIndex = idx + 1;
          this.extractionStatus = `${this.progressLabels[idx + 1]}...`;
        }
      }, (idx + 1) * 1100);
      this.stepTimers.push(timer);
    });
  }

  private finishSteps() {
    this.clearStepTimers();
    this.activeStepIndex = this.progressLabels.length;
  }

  private clearStepTimers() {
    this.stepTimers.forEach(id => clearTimeout(id));
    this.stepTimers = [];
  }
}
